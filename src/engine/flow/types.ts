export const NODE_KINDS = ['start', 'message', 'buttons', 'capture', 'condition', 'assign', 'handoff', 'end'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const CAPTURE_TYPES = ['text', 'number', 'dni', 'ruc', 'email', 'mobile'] as const;
export type CaptureType = (typeof CAPTURE_TYPES)[number];

export const MAX_BUTTON_OPTIONS = 3;
export const MAX_RETRIES = 5;

export interface Position {
  readonly x: number;
  readonly y: number;
}

interface NodeBase {
  readonly id: string;
  readonly title: string;
  readonly position: Position;
}

export interface StartNode extends NodeBase {
  readonly kind: 'start';
}

export interface MessageNode extends NodeBase {
  readonly kind: 'message';
  readonly text: string;
}

export interface ButtonOption {
  readonly id: string;
  readonly label: string;
}

export interface ButtonsNode extends NodeBase {
  readonly kind: 'buttons';
  readonly text: string;
  readonly options: readonly ButtonOption[];
  /** Variable donde se guarda el texto del botón elegido; vacío si no se guarda. */
  readonly variable: string;
}

export interface CaptureNode extends NodeBase {
  readonly kind: 'capture';
  readonly prompt: string;
  readonly variable: string;
  readonly inputType: CaptureType;
  /** Reintentos después del primer intento fallido; al agotarse sale por "sin respuesta válida". */
  readonly maxRetries: number;
  /** Mensaje al reintentar; vacío usa el mensaje por defecto del tipo de dato. */
  readonly retryMessage: string;
}

export interface ConditionNode extends NodeBase {
  readonly kind: 'condition';
  readonly expression: string;
}

export interface AssignNode extends NodeBase {
  readonly kind: 'assign';
  readonly variable: string;
  readonly expression: string;
}

export interface HandoffNode extends NodeBase {
  readonly kind: 'handoff';
  readonly text: string;
}

export interface EndNode extends NodeBase {
  readonly kind: 'end';
  readonly text: string;
}

export type FlowNode =
  | StartNode
  | MessageNode
  | ButtonsNode
  | CaptureNode
  | ConditionNode
  | AssignNode
  | HandoffNode
  | EndNode;

export type NodeOfKind<K extends NodeKind> = Extract<FlowNode, { kind: K }>;

/** Conexión de una salida concreta (sourcePort) hacia la entrada de otro nodo. */
export interface Edge {
  readonly source: string;
  readonly sourcePort: string;
  readonly target: string;
}

export const FLOW_VERSION = 1;

export interface Flow {
  readonly version: typeof FLOW_VERSION;
  readonly name: string;
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly Edge[];
}
