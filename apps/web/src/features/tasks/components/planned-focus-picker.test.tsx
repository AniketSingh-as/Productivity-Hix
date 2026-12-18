// @vitest-environment jsdom
import { useState } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PlannedFocusPicker } from "./planned-focus-picker";

function ControlledPicker({ initial = 30 }: { initial?: number | null }) {
  const [val, setVal] = useState<number | null>(initial);
  return <PlannedFocusPicker value={val} onChange={setVal} variant="tasks" />;
}

describe("PlannedFocusPicker", () => {
  afterEach(() => {
    cleanup();
  });

  it("allows changing from 30m to another preset (15m, 1h) and No estimate inside portal", () => {
    render(<ControlledPicker initial={30} />);

    const trigger = screen.getByTitle("Select planned focus duration");
    expect(trigger.textContent).toContain("30m");

    // Open popover
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Planned focus options" });
    expect(dialog).toBeTruthy();

    // Simulate real browser pointerDown -> mouseDown -> click sequence on 15m preset
    const btn15 = screen.getByRole("button", { name: "15m" });
    fireEvent.pointerDown(btn15);
    fireEvent.mouseDown(btn15);
    fireEvent.click(btn15);

    expect(trigger.textContent).toContain("15m");
    expect(screen.queryByRole("dialog", { name: "Planned focus options" })).toBeNull();

    // Re-open and switch to 1h
    fireEvent.click(trigger);
    const btn1h = screen.getByRole("button", { name: "1h" });
    fireEvent.pointerDown(btn1h);
    fireEvent.mouseDown(btn1h);
    fireEvent.click(btn1h);

    expect(trigger.textContent).toContain("1h");

    // Re-open and clear estimate
    fireEvent.click(trigger);
    const btnClear = screen.getByRole("button", { name: "No estimate" });
    fireEvent.pointerDown(btnClear);
    fireEvent.mouseDown(btnClear);
    fireEvent.click(btnClear);

    expect(trigger.textContent).toContain("–");
  });

  it("supports custom duration entry in minutes and hours inside portal", () => {
    const onChange = vi.fn();
    render(<PlannedFocusPicker value={30} onChange={onChange} variant="tasks" />);

    fireEvent.click(screen.getByTitle("Select planned focus duration"));

    const input = screen.getByPlaceholderText("120");
    fireEvent.pointerDown(input);
    fireEvent.mouseDown(input);
    fireEvent.change(input, { target: { value: "45" } });
    expect(onChange).toHaveBeenLastCalledWith(45);

    // Toggle unit from min -> hr
    const unitBtn = screen.getByTitle("Toggle between minutes and hours");
    fireEvent.pointerDown(unitBtn);
    fireEvent.mouseDown(unitBtn);
    fireEvent.click(unitBtn);
    expect(unitBtn.textContent).toBe("hr");

    fireEvent.change(screen.getByPlaceholderText("1.5"), { target: { value: "1.5" } });
    expect(onChange).toHaveBeenLastCalledWith(90);

    const setBtn = screen.getByRole("button", { name: "Set" });
    fireEvent.pointerDown(setBtn);
    fireEvent.mouseDown(setBtn);
    fireEvent.click(setBtn);

    expect(screen.queryByRole("dialog", { name: "Planned focus options" })).toBeNull();
  });

  it("does not emit spurious onChange when opened and dismissed outside without editing", () => {
    const onChange = vi.fn();
    render(<PlannedFocusPicker value={30} onChange={onChange} variant="tasks" />);

    fireEvent.click(screen.getByTitle("Select planned focus duration"));
    expect(screen.getByRole("dialog", { name: "Planned focus options" })).toBeTruthy();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Planned focus options" })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
