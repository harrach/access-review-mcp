import { describeServer } from "./helpers/server.js";

describeServer("newest protocol", { versionNegotiation: { mode: "auto" } });
