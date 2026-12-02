import type {
  OrderCustomerDto,
  ShippingAddressDto,
} from '../orders/dto/create-order.dto';

// Formato que a API devolve e recebe: { customer, shipping }.
export interface BuyerProfileResponse {
  customer: { name: string; cpf: string; phone: string };
  shipping: {
    zip: string;
    street: string;
    number: string;
    complement: string;
    district: string;
    city: string;
    state: string;
  };
}

// Colunas do banco (mesmos nomes em Order e BuyerProfile).
export interface BuyerColumns {
  customerName: string | null;
  customerCpf: string | null;
  customerPhone: string | null;
  shippingZip: string | null;
  shippingStreet: string | null;
  shippingNumber: string | null;
  shippingComplement: string | null;
  shippingDistrict: string | null;
  shippingCity: string | null;
  shippingState: string | null;
}

export const BUYER_COLUMNS_SELECT = {
  customerName: true,
  customerCpf: true,
  customerPhone: true,
  shippingZip: true,
  shippingStreet: true,
  shippingNumber: true,
  shippingComplement: true,
  shippingDistrict: true,
  shippingCity: true,
  shippingState: true,
} as const;

// DTO validado → colunas (com trim). Usado ao criar pedido e ao editar o perfil.
export function toBuyerColumns(
  customer: OrderCustomerDto,
  shipping: ShippingAddressDto,
) {
  return {
    customerName: customer.name.trim(),
    customerCpf: customer.cpf,
    customerPhone: customer.phone,
    shippingZip: shipping.zip,
    shippingStreet: shipping.street.trim(),
    shippingNumber: shipping.number.trim(),
    shippingComplement: shipping.complement?.trim() || null,
    shippingDistrict: shipping.district.trim(),
    shippingCity: shipping.city.trim(),
    shippingState: shipping.state,
  };
}

// Colunas → resposta da API.
export function toBuyerProfileResponse(
  row: BuyerColumns,
): BuyerProfileResponse {
  return {
    customer: {
      name: row.customerName ?? '',
      cpf: row.customerCpf ?? '',
      phone: row.customerPhone ?? '',
    },
    shipping: {
      zip: row.shippingZip ?? '',
      street: row.shippingStreet ?? '',
      number: row.shippingNumber ?? '',
      complement: row.shippingComplement ?? '',
      district: row.shippingDistrict ?? '',
      city: row.shippingCity ?? '',
      state: row.shippingState ?? '',
    },
  };
}
