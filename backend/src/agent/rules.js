const toMin = (dt) => Date.parse(`${dt}:00Z`) / 60000;


export function enforceRules(answer) {
  if (answer.status === "PROPOSAL_CREATED") return { ...answer, options: [], warnings: [] };
  const deadline = answer.deadline ? toMin(answer.deadline) : NaN;
  const options = answer.options.map((o) => {
    const arrival = toMin(o.arrival);
    return {
      ...o,
      meetsDeadline: Number.isNaN(deadline) || Number.isNaN(arrival) ? o.meetsDeadline : arrival <= deadline,
      withinBudget: answer.budget > 0 ? o.totalFare <= answer.budget : true,
    };
  });

  
  options.sort(
    (a, b) =>
      Number(b.meetsDeadline) - Number(a.meetsDeadline) ||
      Number(b.withinBudget) - Number(a.withinBudget) ||
      Number(a.connectionRisk === "HIGH") - Number(b.connectionRisk === "HIGH") ||
      a.rank - b.rank
  );
  options.forEach((o, i) => (o.rank = i + 1));

  const warnings = [];
  if (options.length > 0) {
    if (!options.some((o) => o.meetsDeadline)) warnings.push("No option arrives by your deadline.");
    else if (!options.some((o) => o.meetsDeadline && o.withinBudget)) warnings.push("No option meets both your deadline and your budget.");
  }
  return { ...answer, options, warnings };
}