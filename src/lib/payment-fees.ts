export const PLATFORM_FEE_RATE = 0.02;

type FeeConfig = {
  label: string;
  rate: number;
  fixed: number;
};

// ClicknPay charges HH 4% on all gateway transactions.
// We pass 3% to the buyer; HH absorbs the remaining 1%.
const PROCESSING_FEES: Record<string, FeeConfig> = {
  ecocash: { label: "EcoCash processing", rate: 0.03, fixed: 0 },
  onemoney: { label: "OneMoney processing", rate: 0.03, fixed: 0 },
  telecash: { label: "Telecash processing", rate: 0.03, fixed: 0 },
  card: { label: "Card processing", rate: 0.03, fixed: 0 },
  vpayments: { label: "VPayments processing", rate: 0.03, fixed: 0 },
  zipit: { label: "ZIPIT bank fee", rate: 0, fixed: 0.5 },
  cash_on_delivery: { label: "Cash on delivery", rate: 0, fixed: 0 },
};

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function calculateBuyerCharges(subtotal: number, paymentMethod?: string | null) {
  const platformFee = roundMoney(subtotal * PLATFORM_FEE_RATE);
  const config = PROCESSING_FEES[paymentMethod ?? ""] ?? { label: "Payment processing", rate: 0, fixed: 0 };
  const beforeProcessing = subtotal + platformFee;
  const buyerTotal =
    config.rate > 0 || config.fixed > 0
      ? roundMoney((beforeProcessing + config.fixed) / (1 - config.rate))
      : roundMoney(beforeProcessing);
  const processingFee = Math.max(0, roundMoney(buyerTotal - beforeProcessing));

  return {
    subtotal: roundMoney(subtotal),
    platformFee,
    processingFee,
    buyerTotal,
    sellerPayout: roundMoney(subtotal),
    processingLabel: config.label,
    processingRate: config.rate,
    processingFixed: config.fixed,
  };
}

export function splitExistingBuyerTotal(total: number, subtotal: number) {
  // Derive fees from what was *actually* retained (total - subtotal),
  // not from a re-computed 2% of subtotal.  This correctly shows $0
  // for old orders where total_amount === subtotal (no fee was charged).
  const actualRetained = roundMoney(total - subtotal);
  const platformFee = Math.min(actualRetained, roundMoney(subtotal * PLATFORM_FEE_RATE));
  const processingFee = Math.max(0, roundMoney(actualRetained - platformFee));
  return {
    subtotal: roundMoney(subtotal),
    platformFee,
    processingFee,
    buyerTotal: roundMoney(total),
    sellerPayout: roundMoney(subtotal),
  };
}
