// SkinSupplier adapter pattern. Implementations wrap Waxpeer, Skinify, DMarket, etc.
// Game logic never imports a provider SDK directly — always through this interface.
export interface SkinSupplier {
  readonly name: string;
}
