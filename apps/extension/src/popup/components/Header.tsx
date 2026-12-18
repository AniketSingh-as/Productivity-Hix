import { ArrowUpRight, Compass, X } from "lucide-react";
import { openWebDestination } from "../lib/today-selector";

export interface HeaderProps {
  webUrl: string;
  trackingPaused: boolean;
  isStandalone: boolean;
  onClose?: () => void;
}

export function Header({ webUrl, trackingPaused, isStandalone, onClose }: HeaderProps) {
  return (
    <header className="header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Compass size={14} />
        </div>
        <span className="brand-name">ProductiveHix</span>
      </div>

      <div className="header-actions">
        <span
          className={`status-pill ${trackingPaused ? "warn" : "good"}`}
          title={
            trackingPaused
              ? "Browser recording is paused on this browser"
              : "Browser recording is active on this browser"
          }
        >
          <span className="live-dot" aria-hidden="true" />
          {trackingPaused ? "Paused" : "Recording"}
        </span>

        <button
          type="button"
          className="icon-button"
          onClick={() => openWebDestination(webUrl, "/")}
          title="Open ProductiveHix web app"
          aria-label="Open ProductiveHix web app"
        >
          <ArrowUpRight size={15} />
        </button>

        {isStandalone && onClose ? (
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            title="Close window"
            aria-label="Close window"
          >
            <X size={15} />
          </button>
        ) : null}
      </div>
    </header>
  );
}
