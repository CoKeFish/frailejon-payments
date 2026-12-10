

    /**
 * Event: Paid
 */
export interface PaidEvent {
  name: "Paid";
  data: {
    id: bigint;
    payer?: string;
    amount?: bigint;
    collected?: bigint;
    status?: Status;
  };
}

/**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "InvalidAmount" },
  2 : { message: "InvalidDates" },
  3 : { message: "NotFound" },
  4 : { message: "WrongStatus" },
  5 : { message: "FundingClosed" },
  6 : { message: "ExceedsRemaining" },
  7 : { message: "FundingStillOpen" },
  8 : { message: "AlreadyWithdrawn" },
  9 : { message: "NothingToClaim" },
  10 : { message: "NotOverdue" },
  11 : { message: "NoPosition" },
  12 : { message: "AlreadyListed" },
  13 : { message: "InvalidParties" },
  14 : { message: "NoReserve" }
}

export interface Error {
  message: string;
}

/**
 * Union: Status
 */
 export type Status =
  /**
   * Investors are buying fractions.
   */
  { tag: "Funding"; values: void } |
  /**
   * Funding did not complete before the funding deadline; investors get refunds.
   */
  { tag: "FundingFailed"; values: void } |
  /**
   * Fully funded; waiting for the debtor.
   */
  { tag: "Active"; values: void } |
  /**
   * The debtor paid part of the face value.
   */
  { tag: "PartiallyPaid"; values: void } |
  /**
   * Past due with an outstanding balance.
   */
  { tag: "Defaulted"; values: void } |
  /**
   * The debtor paid the full face value.
   */
  { tag: "Paid"; values: void } |
  /**
   * The seller paid the outstanding balance after a default.
   */
  { tag: "Repurchased"; values: void };

/**
 * Event: Claimed
 */
export interface ClaimedEvent {
  name: "Claimed";
  data: {
    id: bigint;
    investor?: string;
    amount?: bigint;
  };
}

/**
 * Event: Created
 */
export interface CreatedEvent {
  name: "Created";
  data: {
    id: bigint;
    cedente?: string;
    face_value?: bigint;
    price?: bigint;
    due_date?: bigint;
  };
}

/**
 * Struct: Position
 */
export interface Position {
  /**
   * What the investor has already claimed from collections.
   */
  claimed: bigint;
  /**
   * What the investor paid for it.
   */
  cost: bigint;
  /**
   * Face value this investor owns.
   */
  face: bigint;
  refunded: boolean;
}

/**
 * Event: Invested
 */
export interface InvestedEvent {
  name: "Invested";
  data: {
    id: bigint;
    investor?: string;
    face?: bigint;
    cost?: bigint;
    status?: Status;
  };
}

/**
 * Struct: Receivable
 */
export interface Receivable {
  cedente: string;
  /**
   * Face value collected so far (debtor payments, reserve and repurchase).
   */
  collected: bigint;
  due_date: bigint;
  face_value: bigint;
  funding_deadline: bigint;
  funding_withdrawn: boolean;
  /**
   * What investors pay in total for the full face value (face value minus discount).
   */
  price: bigint;
  /**
   * Money investors paid in.
   */
  raised: bigint;
  /**
   * Hash of the registrar's identifier for this duplicata. No business data on-chain.
   */
  registry_ref: Uint8Array;
  /**
   * Recourse reserve, fixed when funding completes (`raised * reserve_bps / 10_000`).
   */
  reserve: bigint;
  /**
   * Share of the funding, in basis points, kept as a recourse reserve.
   */
  reserve_bps: number;
  reserve_released: boolean;
  /**
   * Part of the reserve already paid to investors after a default.
   */
  reserve_used: bigint;
  sacado: string;
  /**
   * Face value already sold to investors.
   */
  sold: bigint;
  status: Status;
}

/**
 * Event: Repurchased
 */
export interface RepurchasedEvent {
  name: "Repurchased";
  data: {
    id: bigint;
    cedente?: string;
    amount?: bigint;
    reserve_used?: bigint;
  };
}

/**
 * Event: StatusChanged
 */
export interface StatusChangedEvent {
  name: "StatusChanged";
  data: {
    id: bigint;
    status?: Status;
  };
}

/**
 * Event: ReserveApplied
 */
export interface ReserveAppliedEvent {
  name: "ReserveApplied";
  data: {
    id: bigint;
    amount?: bigint;
    collected?: bigint;
    status?: Status;
  };
}

/**
 * Event: ReserveReleased
 */
export interface ReserveReleasedEvent {
  name: "ReserveReleased";
  data: {
    id: bigint;
    cedente?: string;
    amount?: bigint;
  };
}

/**
 * Event: FundingWithdrawn
 */
export interface FundingWithdrawnEvent {
  name: "FundingWithdrawn";
  data: {
    id: bigint;
    cedente?: string;
    amount?: bigint;
    reserve?: bigint;
  };
}

/**
 * Event: InvestmentRefunded
 */
export interface InvestmentRefundedEvent {
  name: "InvestmentRefunded";
  data: {
    id: bigint;
    investor?: string;
    amount?: bigint;
  };
}
    export type ContractEvent = PaidEvent | ClaimedEvent | CreatedEvent | InvestedEvent | RepurchasedEvent | StatusChangedEvent | ReserveAppliedEvent | ReserveReleasedEvent | FundingWithdrawnEvent | InvestmentRefundedEvent;
    