const COLOR_MAP: Record<string, string> = {
  green: "#22c55e",
  red: "#dc2626", 
  blue: "#3b82f6",
  yellow: "#eab308",
  gray: "#9ca3af",
};

export interface MonthStatus {
  color: "green" | "red" | "blue" | "yellow" | "gray";
}

export function generateProgressBarSvg(months: MonthStatus[]): string {
  const boxSize = 12;
  const gap = 1;
  const borderRadius = 2;
  const padding = 2;
  
  const width = (months.length * boxSize) + ((months.length - 1) * gap);
  const height = boxSize + (padding * 2);
  
  const boxes = months.map((month, index) => {
    const x = index * (boxSize + gap);
    const y = padding;
    const fill = COLOR_MAP[month.color] || COLOR_MAP.gray;
    
    return `<rect x="${x}" y="${y}" width="${boxSize}" height="${boxSize}" rx="${borderRadius}" fill="${fill}"/>`;
  }).join("");
  
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${boxes}</svg>`;
  
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function generateColorBoxSvg(color: "green" | "red" | "blue" | "yellow" | "gray"): string {
  const boxSize = 12;
  const borderRadius = 2;
  const fill = COLOR_MAP[color] || COLOR_MAP.gray;
  
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${boxSize}" height="${boxSize}" viewBox="0 0 ${boxSize} ${boxSize}"><rect width="${boxSize}" height="${boxSize}" rx="${borderRadius}" fill="${fill}"/></svg>`;
  
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function getComplianceColor(status: string, hasAlerts: boolean): "green" | "red" | "blue" | "yellow" | "gray" {
  if (status === "Exempt") return "blue";
  if (status === "Non-Compliant") return "red";
  if (status === "Compliant" && hasAlerts) return "yellow";
  if (status === "Compliant") return "green";
  return "gray";
}

export function formatHoursText(reported: number, required: number, status: string): string {
  if (status === "Exempt") return "Exempt";
  return `${Math.round(reported)}/${Math.round(required)}`;
}
