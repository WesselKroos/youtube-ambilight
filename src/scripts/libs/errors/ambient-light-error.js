export class AmbientlightError extends Error {
  doNotReport = false;
  constructor(message, details, doNotReport = false) {
    super(message);
    this.details = details;
    this.doNotReport = doNotReport;
  }
}
