// What Performance tuning writes. Flow offload is firewall defaults.
// Packet steering is OpenWrt's own network.globals option, not a
// board script. The CPU policy is a governor name the kernel offers.

export type Steering = '0' | '1' | '2';

export interface TuningForm {
  flow: boolean;
  flowHw: boolean;
  steering: Steering;
  governor: string;
}

export function steeringValue(value: string | undefined): Steering {
  return value === '1' || value === '2' ? value : '0';
}

/** Hardware offload cannot stay on while a Smart Queue is enabled. */
export function hardwareAllowed(flowHw: boolean, sqmOn: boolean): boolean {
  return !(flowHw && sqmOn);
}

export function tuningChanges(form: TuningForm, sqmOn: boolean): { flowHw: boolean; blocked: boolean } {
  if (form.flowHw && sqmOn) return { flowHw: false, blocked: true };
  return { flowHw: form.flowHw, blocked: false };
}
