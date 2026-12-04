// An export that cannot be read as it is: the wrong week, a missing column or
// a value that is not a number. The message says what to fix.
export class ExportProblem extends Error {
  override readonly name = "ExportProblem";
}
