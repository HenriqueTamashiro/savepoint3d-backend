import type { IncomingHttpHeaders } from 'http';
import type { PaymentStatus } from '../../../generated/prisma/enums';

// "Porta" (port) do gateway: o resto do sistema só conhece esta interface.
// Trocar de Mercado Pago para Pagar.me (ou do fake para um real) é criar outra
// classe que implementa PaymentGateway e mudar PAYMENT_PROVIDER no .env.
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface GatewayCustomer {
  name: string;
  cpf: string; // só dígitos
}

export interface PixChargeInput {
  paymentId: string; // id do pagamento
  amountInCents: number;
  description: string;
  customer: GatewayCustomer;
}

export interface PixCharge {
  providerPaymentId: string;
  status: PaymentStatus;
  copyPaste: string;
  qrCodeBase64: string | null;
  expiresAt: Date;
}

export interface MeliPixCharge {
  id: string;
  status: string;
  qr_code: string;
  qr_code_base64: string | null;
  date_of_expiration: Date;
}

// De onde vem o cartão: um token novo (gerado no navegador pelo SDK do
// gateway; save = a pessoa pediu para guardar) ou um cartão já salvo no gateway.
export type CardSource =
  | { token: string; save: boolean }
  | { providerCardId: string };

export interface CardChargeInput extends PixChargeInput {
  card: CardSource;
  installments: number;
}

// Cartão guardado no cofre do gateway. Nós só ficamos com a referência
// (providerCardId) e com o que aparece na tela.
export interface GatewaySavedCard {
  providerCardId: string;
  brand: string;
  lastDigits: string;
  expMonth: number;
  expYear: number; // 4 dígitos: 2028
}

export interface CardCharge {
  providerPaymentId: string;
  status: PaymentStatus; // PAID, FAILED ou PENDING (em análise)
  brand: string | null;
  lastDigits: string | null;
  failureReason: string | null;
  // Preenchido quando save = true e o gateway guardou o cartão.
  savedCard: GatewaySavedCard | null;
}

export interface WebhookRequest {
  headers: IncomingHttpHeaders;
  rawBody: Buffer | undefined;
}

export interface GatewayEvent {
  providerPaymentId: string;
  status: PaymentStatus;
}

export interface PaymentGateway {
  readonly name: string;
  createPixCharge(input: PixChargeInput): Promise<PixCharge>;
  createCardCharge(input: CardChargeInput): Promise<CardCharge>;
  // Confere a assinatura e devolve o evento; null = notificação inválida.
  // Gateways reais: confirme o status consultando a API deles, não confie só
  // no corpo da notificação.
  parseWebhook(request: WebhookRequest): Promise<GatewayEvent | null>;
  // Apaga o cartão do cofre do gateway (LGPD art. 18, § 6º: quem recebeu o
  // dado repete a eliminação). Gateways reais costumam pedir também o id do
  // "customer" deles; guarde-o quando integrar um.
  deleteSavedCard(providerCardId: string): Promise<void>;
}
