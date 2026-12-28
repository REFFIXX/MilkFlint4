export type Device = 'phone' | 'laptop';
export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Router {
  backend: 'vm' | 'docker';
  url: string;
  password: string;
  mac: Record<Device, string>;
  exec(command: string): Promise<CommandResult>;
  restart(): Promise<void>;
  online(device: Device): Promise<boolean>;
  addressOf(device: Device): Promise<string | undefined>;
}

export interface BrowserOptions {
  headed: boolean;
  mobile: boolean;
  out: string;
  scenario: string;
}
