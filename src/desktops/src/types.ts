export type Step = "pick" | "review" | "apply" | "done";

export interface Cmd {
  display: string;
  program: string;
  args: string[];
  elevated: boolean;
}

export interface Distro {
  id: string;
  idLike: string;
  name: string;
  family: "arch" | "fedora" | "debian" | "unknown";
  packageManager: string;
  aurHelper: string | null;
  isUbuntu: boolean;
  isLinux: boolean;
}

export interface ItemState {
  id: string;
  name: string;
  kind: "desktop" | "wm";
  description: string;
  available: boolean;
  installed: boolean;
  inUse: boolean;
  packages: string[];
  source: string;
  note: string | null;
  sessionId: string;
}

export interface ShellState {
  id: string;
  name: string;
  repo: string;
}

export interface SystemState {
  distro: Distro;
  items: ItemState[];
  shells: ShellState[];
  currentSession: string;
  displayManager: string | null;
  sessionList: string[];
}

export interface Selection {
  selected: string[];
  defaultLogin: string | null;
  shell: string | null;
}

export interface PlanStep {
  key: string;
  title: string;
  detail: string;
  kind: "repo" | "install" | "remove" | "shell" | "login";
  commands: Cmd[];
  notes: string[];
}

export interface Plan {
  distro: Distro;
  steps: PlanStep[];
  notes: string[];
}

export interface LogLine {
  kind: string;
  text: string;
}

export interface ApplyResult {
  ok: boolean;
  ran: number;
  failed: string | null;
}
