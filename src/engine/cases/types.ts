// One trainer / recognition case (new_docs/SPEC_2.md § 3.2). `setup` defaults to the inverse
// of algs[0]. Every case is machine-verified in tests/engine/cases.test.ts.
export interface Case {
  id: string;
  name: string;
  group: string;
  algs: readonly string[];
  setup?: string;
}
