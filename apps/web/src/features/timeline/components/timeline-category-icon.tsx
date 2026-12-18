"use client";

import React from "react";
import {
  BookOpen,
  Bug,
  Code2,
  Download,
  FileText,
  Film,
  FolderOpen,
  Gamepad2,
  GitPullRequest,
  GraduationCap,
  HelpCircle,
  MessageSquare,
  Moon,
  Music,
  PlayCircle,
  Search,
  Settings,
  Shield,
} from "lucide-react";
import type { TimelineIconKind } from "./timeline-theme";

interface TimelineCategoryIconProps {
  kind: TimelineIconKind;
  className?: string;
}

export function TimelineCategoryIcon({ kind, className = "h-3 w-3" }: TimelineCategoryIconProps) {
  switch (kind) {
    case "code":
      return <Code2 className={className} />;
    case "bug":
      return <Bug className={className} />;
    case "review":
      return <GitPullRequest className={className} />;
    case "book":
      return <BookOpen className={className} />;
    case "search":
      return <Search className={className} />;
    case "tutorial":
      return <GraduationCap className={className} />;
    case "writing":
      return <FileText className={className} />;
    case "chat":
      return <MessageSquare className={className} />;
    case "folder":
      return <FolderOpen className={className} />;
    case "download":
      return <Download className={className} />;
    case "admin":
      return <Shield className={className} />;
    case "video":
      return <PlayCircle className={className} />;
    case "music":
      return <Music className={className} />;
    case "local_media":
      return <Film className={className} />;
    case "game":
      return <Gamepad2 className={className} />;
    case "settings":
      return <Settings className={className} />;
    case "away":
      return <Moon className={className} />;
    case "unknown":
    default:
      return <HelpCircle className={className} />;
  }
}
