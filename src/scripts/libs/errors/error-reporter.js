// Errors are written to the local browser console only. No telemetry or crash
// reports are sent to a third party.
export default class ErrorReporter {
  static captureException(error) {
    if (error?.details) {
      console.error(error, error.details);
    } else {
      console.error(error);
    }
  }
}
