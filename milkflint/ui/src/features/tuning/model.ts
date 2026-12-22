// What Performance tuning writes. Flow offload is firewall defaults.
// Packet steering is OpenWrt's own network.globals option, not a
// board script. CPU policy, TCP congestion control, and conntrack max
// are stock Linux controls persisted on every boot by milkflint-tuning.

export type Steering = '0' | '1' | '2';

export const CONNTRACK_PRESETS = [
  { value: 'auto', label: 'Auto (kernel default)' },
  { value: '65536', label: '65,536 connections' },
  { value: '131072', label: '131,072 connections' },
  { value: '262144', label: '262,144 connections' },
] as const;

export interface TuningForm {
  flow: boolean;
  flowHw: boolean;
  steering: Steering;
  governor: string;
  tcpCc?: string;
  conntrackSetting?: string;
}

export function steeringValue(value: string | undefined): Steering {
  return value === '1' || value === '2' ? value : '0';
}

/** Hardware offload cannot stay on while a Smart Queue is enabled. */
export function hardwareAllowed(flowHw: boolean, sqmOn: boolean): boolean {
  return !(flowHw && sqmOn);
}

/** Keep fw4's flow_offloading and flow_offloading_hw strictly consistent. */
export function applyFlowChoice(
  current: { flow: boolean; flowHw: boolean },
  patch: { flow?: boolean; flowHw?: boolean },
  sqmOn: boolean,
): { flow: boolean; flowHw: boolean } {
  const nextFlow = patch.flow ?? current.flow;
  let nextHw = patch.flowHw ?? current.flowHw;
  if (patch.flow === false) nextHw = false;
  if (patch.flowHw === true && !sqmOn) return { flow: true, flowHw: true };
  if (sqmOn) nextHw = false;
  return { flow: nextFlow, flowHw: nextFlow ? nextHw : false };
}

export function tuningChanges(form: TuningForm, sqmOn: boolean): { flowHw: boolean; blocked: boolean } {
  if (form.flowHw && sqmOn) return { flowHw: false, blocked: true };
  if (!form.flow && form.flowHw) return { flowHw: false, blocked: false };
  return { flowHw: form.flowHw, blocked: false };
}
