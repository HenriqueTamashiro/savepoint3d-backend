export interface MeliPix {
  type: string;
  total_amount: string;
  processing_mode: string;
  external_reference: string;
  transactions: {
    payments: [
      { amount: string; payment_method: { id: string; type: string } },
    ];
  };
  payer: { email: string; first_name: string };
}

export interface MeliPixResp {
  id: string;
  type: string;
  processing_mode: string;
  external_reference: string;
  total_amount: string;
  total_paid_amount: string;
  country_code: string;
  user_id: string;
  status: string;
  status_detail: string;
  capture_mode: string;
  currency: string;
  created_date: string;
  last_updated_date: string;
  integration: { application_id: string };
  transactions: {
    payments: [
      {
        id: string;
        amount: string;
        date_of_expiration: string;
        reference_id: string;
        status: string;
        status_detail: string;
        payment_method: {
          id: string;
          type: string;
          ticket_url: string;
          qr_code: string;
          qr_code_base64: string;
        };
      },
    ];
  };
}
export type MeliStatusKey = `${string}:${string}`;

const test = {};
