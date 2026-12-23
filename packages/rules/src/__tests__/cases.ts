import { employerNpsCases } from "./employer-nps.cases";
import { homeLoanCases } from "./home-loan.cases";
import { hraCases } from "./hra.cases";
import { ltaCases } from "./lta.cases";
import { proofsCases } from "./proofs.cases";
import { regimeCases } from "./regime.cases";
import { sec123Cases } from "./sec123.cases";
import { sec126Cases } from "./sec126.cases";

export const tables = {
  regime: regimeCases, hra: hraCases, sec123: sec123Cases, sec126: sec126Cases,
  "home-loan": homeLoanCases, lta: ltaCases, "employer-nps": employerNpsCases, proofs: proofsCases,
};
export const allCases = Object.values(tables).flat();
