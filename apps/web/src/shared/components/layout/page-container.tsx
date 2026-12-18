import React from "react";

interface PageContainerProps {
  children: React.ReactNode;
  className?: string;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "content" | "full";
}

const maxWidthMap = {
  sm: "max-w-3xl",
  md: "max-w-4xl",
  lg: "max-w-6xl",
  xl: "max-w-7xl",
  content: "max-w-[1180px]",
  full: "max-w-full",
};

export function PageContainer({
  children,
  className = "",
  maxWidth = "full",
}: PageContainerProps) {
  return (
    <div
      className={`w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6 ${maxWidthMap[maxWidth]} ${className}`}
    >
      {children}
    </div>
  );
}
