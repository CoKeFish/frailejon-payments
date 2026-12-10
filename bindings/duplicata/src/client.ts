import {Receivable, Position, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  get(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Receivable, Error>>>;
  /**
   * The debtor (or anyone on their behalf) pays all or part of the outstanding face value.
   * Payments are accepted after a default too.
   */
  pay(args: { id: bigint; payer: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Receivable, Error>>>;
  /**
   * An investor claims their share of what has been collected so far.
   */
  claim(args: { id: bigint; investor: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  count(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  token(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  /**
   * The seller lists a registered duplicata for fractional funding.
   *
   * A registrar reference can back only one listing at a time; it becomes free again only
   * if that listing's funding failed.
   */
  create(args: { cedente: string | Address; sacado: string | Address; registry_ref: Uint8Array; face_value: bigint; price: bigint; reserve_bps: number; funding_deadline: bigint; due_date: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * An investor buys `face` units of face value. The cost is the pro-rata price, rounded
   * up so the seller never receives less than the agreed price.
   */
  invest(args: { id: bigint; investor: string | Address; face: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  position(args: { id: bigint; investor: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<Position, Error>>>;
  /**
   * What `investor` could claim right now.
   */
  claimable(args: { id: bigint; investor: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * After a default, the seller pays the outstanding balance (recourse). The reserve is
   * applied first, so the seller only pays what it does not cover.
   */
  repurchase(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Receivable, Error>>>;
  /**
   * After the due date, anyone can mark an unpaid duplicata as defaulted.
   */
  mark_default(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Receivable, Error>>>;
  /**
   * After a default, anyone can apply the recourse reserve to the outstanding balance, so
   * investors are covered without waiting for the seller.
   */
  apply_reserve(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Receivable, Error>>>;
  /**
   * Once the duplicata is paid or repurchased, the seller gets back what is left of the
   * recourse reserve.
   */
  release_reserve(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * The seller withdraws what investors paid, minus the recourse reserve, once the
   * duplicata is fully funded.
   */
  withdraw_funding(args: { id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * After the funding deadline, an investor in a duplicata that was not fully funded gets
   * back exactly what they paid. Anyone can trigger it: the money only goes to the investor.
   */
  refund_investment(args: { id: bigint; investor: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABQAAAAAAAAAAAAAABFBhaWQAAAABAAAABHBhaWQAAAAFAAAAAAAAAAJpZAAAAAAABgAAAAEAAAAAAAAABXBheWVyAAAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAAAAAACWNvbGxlY3RlZAAAAAAAAAsAAAAAAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAGU3RhdHVzAAAAAAAAAAAAAg==", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAADgAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAEAAAAAAAAADEludmFsaWREYXRlcwAAAAIAAAAAAAAACE5vdEZvdW5kAAAAAwAAAAAAAAALV3JvbmdTdGF0dXMAAAAABAAAAAAAAAANRnVuZGluZ0Nsb3NlZAAAAAAAAAUAAAAAAAAAEEV4Y2VlZHNSZW1haW5pbmcAAAAGAAAAAAAAABBGdW5kaW5nU3RpbGxPcGVuAAAABwAAAAAAAAAQQWxyZWFkeVdpdGhkcmF3bgAAAAgAAAAAAAAADk5vdGhpbmdUb0NsYWltAAAAAAAJAAAAAAAAAApOb3RPdmVyZHVlAAAAAAAKAAAAAAAAAApOb1Bvc2l0aW9uAAAAAAALAAAAAAAAAA1BbHJlYWR5TGlzdGVkAAAAAAAADAAAAAAAAAAOSW52YWxpZFBhcnRpZXMAAAAAAA0AAAAAAAAACU5vUmVzZXJ2ZQAAAAAAAA4=", "AAAAAgAAAAAAAAAAAAAABlN0YXR1cwAAAAAABwAAAAAAAAAfSW52ZXN0b3JzIGFyZSBidXlpbmcgZnJhY3Rpb25zLgAAAAAHRnVuZGluZwAAAAAAAAAATEZ1bmRpbmcgZGlkIG5vdCBjb21wbGV0ZSBiZWZvcmUgdGhlIGZ1bmRpbmcgZGVhZGxpbmU7IGludmVzdG9ycyBnZXQgcmVmdW5kcy4AAAANRnVuZGluZ0ZhaWxlZAAAAAAAAAAAAAAlRnVsbHkgZnVuZGVkOyB3YWl0aW5nIGZvciB0aGUgZGVidG9yLgAAAAAAAAZBY3RpdmUAAAAAAAAAAAAnVGhlIGRlYnRvciBwYWlkIHBhcnQgb2YgdGhlIGZhY2UgdmFsdWUuAAAAAA1QYXJ0aWFsbHlQYWlkAAAAAAAAAAAAACVQYXN0IGR1ZSB3aXRoIGFuIG91dHN0YW5kaW5nIGJhbGFuY2UuAAAAAAAACURlZmF1bHRlZAAAAAAAAAAAAAAkVGhlIGRlYnRvciBwYWlkIHRoZSBmdWxsIGZhY2UgdmFsdWUuAAAABFBhaWQAAAAAAAAAOFRoZSBzZWxsZXIgcGFpZCB0aGUgb3V0c3RhbmRpbmcgYmFsYW5jZSBhZnRlciBhIGRlZmF1bHQuAAAAC1JlcHVyY2hhc2VkAA==", "AAAABQAAAAAAAAAAAAAAB0NsYWltZWQAAAAAAQAAAAdjbGFpbWVkAAAAAAMAAAAAAAAAAmlkAAAAAAAGAAAAAQAAAAAAAAAIaW52ZXN0b3IAAAATAAAAAAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAAB0NyZWF0ZWQAAAAAAQAAAAdjcmVhdGVkAAAAAAUAAAAAAAAAAmlkAAAAAAAGAAAAAQAAAAAAAAAHY2VkZW50ZQAAAAATAAAAAAAAAAAAAAAKZmFjZV92YWx1ZQAAAAAACwAAAAAAAAAAAAAABXByaWNlAAAAAAAACwAAAAAAAAAAAAAACGR1ZV9kYXRlAAAABgAAAAAAAAAC", "AAAAAQAAAAAAAAAAAAAACFBvc2l0aW9uAAAABAAAADdXaGF0IHRoZSBpbnZlc3RvciBoYXMgYWxyZWFkeSBjbGFpbWVkIGZyb20gY29sbGVjdGlvbnMuAAAAAAdjbGFpbWVkAAAAAAsAAAAeV2hhdCB0aGUgaW52ZXN0b3IgcGFpZCBmb3IgaXQuAAAAAAAEY29zdAAAAAsAAAAeRmFjZSB2YWx1ZSB0aGlzIGludmVzdG9yIG93bnMuAAAAAAAEZmFjZQAAAAsAAAAAAAAACHJlZnVuZGVkAAAAAQ==", "AAAABQAAAAAAAAAAAAAACEludmVzdGVkAAAAAQAAAAhpbnZlc3RlZAAAAAUAAAAAAAAAAmlkAAAAAAAGAAAAAQAAAAAAAAAIaW52ZXN0b3IAAAATAAAAAAAAAAAAAAAEZmFjZQAAAAsAAAAAAAAAAAAAAARjb3N0AAAACwAAAAAAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAZTdGF0dXMAAAAAAAAAAAAC", "AAAAAQAAAAAAAAAAAAAAClJlY2VpdmFibGUAAAAAABAAAAAAAAAAB2NlZGVudGUAAAAAEwAAAEZGYWNlIHZhbHVlIGNvbGxlY3RlZCBzbyBmYXIgKGRlYnRvciBwYXltZW50cywgcmVzZXJ2ZSBhbmQgcmVwdXJjaGFzZSkuAAAAAAAJY29sbGVjdGVkAAAAAAAACwAAAAAAAAAIZHVlX2RhdGUAAAAGAAAAAAAAAApmYWNlX3ZhbHVlAAAAAAALAAAAAAAAABBmdW5kaW5nX2RlYWRsaW5lAAAABgAAAAAAAAARZnVuZGluZ193aXRoZHJhd24AAAAAAAABAAAAUFdoYXQgaW52ZXN0b3JzIHBheSBpbiB0b3RhbCBmb3IgdGhlIGZ1bGwgZmFjZSB2YWx1ZSAoZmFjZSB2YWx1ZSBtaW51cyBkaXNjb3VudCkuAAAABXByaWNlAAAAAAAACwAAABhNb25leSBpbnZlc3RvcnMgcGFpZCBpbi4AAAAGcmFpc2VkAAAAAAALAAAAUUhhc2ggb2YgdGhlIHJlZ2lzdHJhcidzIGlkZW50aWZpZXIgZm9yIHRoaXMgZHVwbGljYXRhLiBObyBidXNpbmVzcyBkYXRhIG9uLWNoYWluLgAAAAAAAAxyZWdpc3RyeV9yZWYAAAPuAAAAIAAAAFFSZWNvdXJzZSByZXNlcnZlLCBmaXhlZCB3aGVuIGZ1bmRpbmcgY29tcGxldGVzIChgcmFpc2VkICogcmVzZXJ2ZV9icHMgLyAxMF8wMDBgKS4AAAAAAAAHcmVzZXJ2ZQAAAAALAAAAQlNoYXJlIG9mIHRoZSBmdW5kaW5nLCBpbiBiYXNpcyBwb2ludHMsIGtlcHQgYXMgYSByZWNvdXJzZSByZXNlcnZlLgAAAAAAC3Jlc2VydmVfYnBzAAAAAAQAAAAAAAAAEHJlc2VydmVfcmVsZWFzZWQAAAABAAAAPlBhcnQgb2YgdGhlIHJlc2VydmUgYWxyZWFkeSBwYWlkIHRvIGludmVzdG9ycyBhZnRlciBhIGRlZmF1bHQuAAAAAAAMcmVzZXJ2ZV91c2VkAAAACwAAAAAAAAAGc2FjYWRvAAAAAAATAAAAJUZhY2UgdmFsdWUgYWxyZWFkeSBzb2xkIHRvIGludmVzdG9ycy4AAAAAAAAEc29sZAAAAAsAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAZTdGF0dXMAAA==", "AAAABQAAAAAAAAAAAAAAC1JlcHVyY2hhc2VkAAAAAAEAAAALcmVwdXJjaGFzZWQAAAAABAAAAAAAAAACaWQAAAAAAAYAAAABAAAAAAAAAAdjZWRlbnRlAAAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAAxyZXNlcnZlX3VzZWQAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAADVN0YXR1c0NoYW5nZWQAAAAAAAABAAAADnN0YXR1c19jaGFuZ2VkAAAAAAACAAAAAAAAAAJpZAAAAAAABgAAAAEAAAAAAAAABnN0YXR1cwAAAAAH0AAAAAZTdGF0dXMAAAAAAAAAAAAC", "AAAAAAAAAAAAAAADZ2V0AAAAAAEAAAAAAAAAAmlkAAAAAAAGAAAAAQAAA+kAAAfQAAAAClJlY2VpdmFibGUAAAAAAAM=", "AAAAAAAAAIFUaGUgZGVidG9yIChvciBhbnlvbmUgb24gdGhlaXIgYmVoYWxmKSBwYXlzIGFsbCBvciBwYXJ0IG9mIHRoZSBvdXRzdGFuZGluZyBmYWNlIHZhbHVlLgpQYXltZW50cyBhcmUgYWNjZXB0ZWQgYWZ0ZXIgYSBkZWZhdWx0IHRvby4AAAAAAAADcGF5AAAAAAMAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAH0AAAAApSZWNlaXZhYmxlAAAAAAAD", "AAAABQAAAAAAAAAAAAAADlJlc2VydmVBcHBsaWVkAAAAAAABAAAAD3Jlc2VydmVfYXBwbGllZAAAAAAEAAAAAAAAAAJpZAAAAAAABgAAAAEAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAAAAAACWNvbGxlY3RlZAAAAAAAAAsAAAAAAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAGU3RhdHVzAAAAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAD1Jlc2VydmVSZWxlYXNlZAAAAAABAAAAEHJlc2VydmVfcmVsZWFzZWQAAAADAAAAAAAAAAJpZAAAAAAABgAAAAEAAAAAAAAAB2NlZGVudGUAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAC", "AAAAAAAAAEFBbiBpbnZlc3RvciBjbGFpbXMgdGhlaXIgc2hhcmUgb2Ygd2hhdCBoYXMgYmVlbiBjb2xsZWN0ZWQgc28gZmFyLgAAAAAAAAVjbGFpbQAAAAAAAAIAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAhpbnZlc3RvcgAAABMAAAABAAAD6QAAAAsAAAAD", "AAAAAAAAAAAAAAAFY291bnQAAAAAAAAAAAAAAQAAAAY=", "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAAAAAAAAQAAABM=", "AAAABQAAAAAAAAAAAAAAEEZ1bmRpbmdXaXRoZHJhd24AAAABAAAAEWZ1bmRpbmdfd2l0aGRyYXduAAAAAAAABAAAAAAAAAACaWQAAAAAAAYAAAABAAAAAAAAAAdjZWRlbnRlAAAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAAdyZXNlcnZlAAAAAAsAAAAAAAAAAg==", "AAAAAAAAALhUaGUgc2VsbGVyIGxpc3RzIGEgcmVnaXN0ZXJlZCBkdXBsaWNhdGEgZm9yIGZyYWN0aW9uYWwgZnVuZGluZy4KCkEgcmVnaXN0cmFyIHJlZmVyZW5jZSBjYW4gYmFjayBvbmx5IG9uZSBsaXN0aW5nIGF0IGEgdGltZTsgaXQgYmVjb21lcyBmcmVlIGFnYWluIG9ubHkKaWYgdGhhdCBsaXN0aW5nJ3MgZnVuZGluZyBmYWlsZWQuAAAABmNyZWF0ZQAAAAAACAAAAAAAAAAHY2VkZW50ZQAAAAATAAAAAAAAAAZzYWNhZG8AAAAAABMAAAAAAAAADHJlZ2lzdHJ5X3JlZgAAA+4AAAAgAAAAAAAAAApmYWNlX3ZhbHVlAAAAAAALAAAAAAAAAAVwcmljZQAAAAAAAAsAAAAAAAAAC3Jlc2VydmVfYnBzAAAAAAQAAAAAAAAAEGZ1bmRpbmdfZGVhZGxpbmUAAAAGAAAAAAAAAAhkdWVfZGF0ZQAAAAYAAAABAAAD6QAAAAYAAAAD", "AAAAAAAAAJBBbiBpbnZlc3RvciBidXlzIGBmYWNlYCB1bml0cyBvZiBmYWNlIHZhbHVlLiBUaGUgY29zdCBpcyB0aGUgcHJvLXJhdGEgcHJpY2UsIHJvdW5kZWQKdXAgc28gdGhlIHNlbGxlciBuZXZlciByZWNlaXZlcyBsZXNzIHRoYW4gdGhlIGFncmVlZCBwcmljZS4AAAAGaW52ZXN0AAAAAAADAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAIaW52ZXN0b3IAAAATAAAAAAAAAARmYWNlAAAACwAAAAEAAAPpAAAACwAAAAM=", "AAAABQAAAAAAAAAAAAAAEkludmVzdG1lbnRSZWZ1bmRlZAAAAAAAAQAAABNpbnZlc3RtZW50X3JlZnVuZGVkAAAAAAMAAAAAAAAAAmlkAAAAAAAGAAAAAQAAAAAAAAAIaW52ZXN0b3IAAAATAAAAAAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAI=", "AAAAAAAAAAAAAAAIcG9zaXRpb24AAAACAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAIaW52ZXN0b3IAAAATAAAAAQAAA+kAAAfQAAAACFBvc2l0aW9uAAAAAw==", "AAAAAAAAACZXaGF0IGBpbnZlc3RvcmAgY291bGQgY2xhaW0gcmlnaHQgbm93LgAAAAAACWNsYWltYWJsZQAAAAAAAAIAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAhpbnZlc3RvcgAAABMAAAABAAAD6QAAAAsAAAAD", "AAAAAAAAAJJBZnRlciBhIGRlZmF1bHQsIHRoZSBzZWxsZXIgcGF5cyB0aGUgb3V0c3RhbmRpbmcgYmFsYW5jZSAocmVjb3Vyc2UpLiBUaGUgcmVzZXJ2ZSBpcwphcHBsaWVkIGZpcnN0LCBzbyB0aGUgc2VsbGVyIG9ubHkgcGF5cyB3aGF0IGl0IGRvZXMgbm90IGNvdmVyLgAAAAAACnJlcHVyY2hhc2UAAAAAAAEAAAAAAAAAAmlkAAAAAAAGAAAAAQAAA+kAAAfQAAAAClJlY2VpdmFibGUAAAAAAAM=", "AAAAAAAAAEVBZnRlciB0aGUgZHVlIGRhdGUsIGFueW9uZSBjYW4gbWFyayBhbiB1bnBhaWQgZHVwbGljYXRhIGFzIGRlZmF1bHRlZC4AAAAAAAAMbWFya19kZWZhdWx0AAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAKUmVjZWl2YWJsZQAAAAAAAw==", "AAAAAAAAAD5gdG9rZW5gIGlzIHRoZSBTdGVsbGFyIEFzc2V0IENvbnRyYWN0IG9mIHRoZSBzZXR0bGVtZW50IGFzc2V0LgAAAAAADV9fY29uc3RydWN0b3IAAAAAAAABAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAA", "AAAAAAAAAItBZnRlciBhIGRlZmF1bHQsIGFueW9uZSBjYW4gYXBwbHkgdGhlIHJlY291cnNlIHJlc2VydmUgdG8gdGhlIG91dHN0YW5kaW5nIGJhbGFuY2UsIHNvCmludmVzdG9ycyBhcmUgY292ZXJlZCB3aXRob3V0IHdhaXRpbmcgZm9yIHRoZSBzZWxsZXIuAAAAAA1hcHBseV9yZXNlcnZlAAAAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAKUmVjZWl2YWJsZQAAAAAAAw==", "AAAAAAAAAGVPbmNlIHRoZSBkdXBsaWNhdGEgaXMgcGFpZCBvciByZXB1cmNoYXNlZCwgdGhlIHNlbGxlciBnZXRzIGJhY2sgd2hhdCBpcyBsZWZ0IG9mIHRoZQpyZWNvdXJzZSByZXNlcnZlLgAAAAAAAA9yZWxlYXNlX3Jlc2VydmUAAAAAAQAAAAAAAAACaWQAAAAAAAYAAAABAAAD6QAAAAsAAAAD", "AAAAAAAAAGlUaGUgc2VsbGVyIHdpdGhkcmF3cyB3aGF0IGludmVzdG9ycyBwYWlkLCBtaW51cyB0aGUgcmVjb3Vyc2UgcmVzZXJ2ZSwgb25jZSB0aGUKZHVwbGljYXRhIGlzIGZ1bGx5IGZ1bmRlZC4AAAAAAAAQd2l0aGRyYXdfZnVuZGluZwAAAAEAAAAAAAAAAmlkAAAAAAAGAAAAAQAAA+kAAAALAAAAAw==", "AAAAAAAAAK5BZnRlciB0aGUgZnVuZGluZyBkZWFkbGluZSwgYW4gaW52ZXN0b3IgaW4gYSBkdXBsaWNhdGEgdGhhdCB3YXMgbm90IGZ1bGx5IGZ1bmRlZCBnZXRzCmJhY2sgZXhhY3RseSB3aGF0IHRoZXkgcGFpZC4gQW55b25lIGNhbiB0cmlnZ2VyIGl0OiB0aGUgbW9uZXkgb25seSBnb2VzIHRvIHRoZSBpbnZlc3Rvci4AAAAAABFyZWZ1bmRfaW52ZXN0bWVudAAAAAAAAAIAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAhpbnZlc3RvcgAAABMAAAABAAAD6QAAAAsAAAAD"]),
      options
    );
  }

   static deploy<T = Client>(args: { token: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    get : this.txFromJson<Result<Receivable, Error>>,  pay : this.txFromJson<Result<Receivable, Error>>,  claim : this.txFromJson<Result<bigint, Error>>,  count : this.txFromJson<bigint>,  token : this.txFromJson<string>,  create : this.txFromJson<Result<bigint, Error>>,  invest : this.txFromJson<Result<bigint, Error>>,  position : this.txFromJson<Result<Position, Error>>,  claimable : this.txFromJson<Result<bigint, Error>>,  repurchase : this.txFromJson<Result<Receivable, Error>>,  mark_default : this.txFromJson<Result<Receivable, Error>>,  apply_reserve : this.txFromJson<Result<Receivable, Error>>,  release_reserve : this.txFromJson<Result<bigint, Error>>,  withdraw_funding : this.txFromJson<Result<bigint, Error>>,  refund_investment : this.txFromJson<Result<bigint, Error>>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Paid" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  paidEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Paid", topicValues);
  }
  /**
   * Build a topics filter row for the "Claimed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  claimedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Claimed", topicValues);
  }
  /**
   * Build a topics filter row for the "Created" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  createdEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Created", topicValues);
  }
  /**
   * Build a topics filter row for the "Invested" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  investedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Invested", topicValues);
  }
  /**
   * Build a topics filter row for the "Repurchased" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  repurchasedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("Repurchased", topicValues);
  }
  /**
   * Build a topics filter row for the "StatusChanged" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  statusChangedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("StatusChanged", topicValues);
  }
  /**
   * Build a topics filter row for the "ReserveApplied" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  reserveAppliedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("ReserveApplied", topicValues);
  }
  /**
   * Build a topics filter row for the "ReserveReleased" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  reserveReleasedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("ReserveReleased", topicValues);
  }
  /**
   * Build a topics filter row for the "FundingWithdrawn" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  fundingWithdrawnEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("FundingWithdrawn", topicValues);
  }
  /**
   * Build a topics filter row for the "InvestmentRefunded" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  investmentRefundedEventFilter(topicValues?: { id?: bigint }): string[] {
    return this.spec.eventTopicFilter("InvestmentRefunded", topicValues);
  }
}