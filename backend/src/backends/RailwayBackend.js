
export class BackendError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "BackendError";
    this.code = code;
  }
}

const notImplemented = (name) => {
  throw new BackendError("NOT_IMPLEMENTED", `${name} is not implemented`);
};


export class RailwayBackend {
  async getBooking(pnr) { notImplemented("getBooking"); }
  async getTrainStatus(trainId, date) { notImplemented("getTrainStatus"); }
  async searchTrains(query) { notImplemented("searchTrains"); }
  async searchWithConnections(query) { notImplemented("searchWithConnections"); }
  async checkAvailability(query) { notImplemented("checkAvailability"); }
  async checkConnectionRisk(arrival, departure) { notImplemented("checkConnectionRisk"); }
  async bookTicket(request) { notImplemented("bookTicket"); }
  async cancelTicket(pnr) { notImplemented("cancelTicket"); }

    async previewBooking(request) { notImplemented("previewBooking"); }
  async previewCancellation(pnr) { notImplemented("previewCancellation"); }
}
