import type { UserPreferences } from "@repo/types";
import type {
  UserPreferencesUpdateInput,
  UserActivityRuleCreateInput,
  UserActivityRuleUpdateInput,
  UserOverrideCreateInput,
  RuleConditionInput,
} from "@repo/validation";

export type SettingsSectionId =
  | "general"
  | "notifications"
  | "privacy"
  | "classification"
  | "devices"
  | "ai"
  | "account"
  | "shortcuts"
  | "help";

export interface UserActivityRule {
  id: string;
  userId: string;
  name: string;
  priority: number;
  isEnabled: boolean;
  applicationPattern: string | null;
  domainPattern: string | null;
  titlePattern: string | null;
  urlPattern: string | null;
  assignedModality: string | null;
  assignedActivityType?: string | null;
  assignedContext: string | null;
  defaultRelevance: string | null;
  conditionJson?: RuleConditionInput[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserActivityOverride {
  id: string;
  userId: string;
  targetTimeWindowStart: string;
  targetTimeWindowEnd: string;
  targetApplication: string;
  targetClaimFamily: string;
  targetClaimType: string;
  overriddenValue: string;
  associatedTaskId?: string | null;
  reason: string | null;
  createdAt: string;
}

export interface DesktopDeviceItem {
  id: string;
  name: string;
  hostname: string | null;
  platform: string;
  osVersion: string | null;
  lastActiveAt: string | null;
  createdAt: string;
}

export interface BrowserInstallationItem {
  id: string;
  name: string;
  browser: string;
  version: string;
  lastSeenAt: string | null;
  lastActiveAt: string | null;
  createdAt: string;
}

export interface AuthDeviceListResponse {
  desktopDevices: DesktopDeviceItem[];
  browserInstallations: BrowserInstallationItem[];
}

export interface AIStatusResponse {
  configured: boolean;
  ready: boolean;
  provider: string | null;
  model: string | null;
}

export interface ExportProgressState {
  status: "idle" | "running" | "done" | "cancelled" | "error";
  bytesReceived: number;
  eventsCount: number | null;
  truncated: boolean;
  snapshotBefore: string | null;
  nextCursor: string | null;
  error: string | null;
}

export type {
  UserPreferences,
  UserPreferencesUpdateInput,
  UserActivityRuleCreateInput,
  UserActivityRuleUpdateInput,
  UserOverrideCreateInput,
  RuleConditionInput,
};
