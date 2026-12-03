// A dependency the service needs in order to work. `check` resolves when the
// dependency is reachable and rejects with the reason when it is not.
export interface HealthProbe {
  readonly name: string;
  check(): Promise<void>;
}
