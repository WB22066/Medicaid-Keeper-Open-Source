interface MonthData {
  year: number;
  month: number;
  color?: 'green' | 'yellow' | 'red' | 'blue' | 'gray' | 'white';
  complianceStatus?: string;
  tooltip?: string;
}

interface MonthlyComplianceProgressBarProps {
  months: MonthData[];
  className?: string;
}

export function MonthlyComplianceProgressBar({ months, className = "" }: MonthlyComplianceProgressBarProps) {
  // Always display exactly 12 blocks
  const displayMonths: MonthData[] = [];
  
  // Take the last 12 months (or less if not enough data)
  const recentMonths = months.slice(-12);
  
  // Pad with gray blocks at the beginning if less than 12 months
  const paddingNeeded = 12 - recentMonths.length;
  for (let i = 0; i < paddingNeeded; i++) {
    displayMonths.push({
      year: 0,
      month: 0,
      color: 'gray',
      tooltip: 'No data'
    });
  }
  
  // Add the actual months
  displayMonths.push(...recentMonths);

  const getBlockColor = (month: MonthData): string => {
    // If color is explicitly provided, use it
    if (month.color) {
      switch (month.color) {
        case 'green':
          return 'bg-green-500';
        case 'yellow':
          return 'bg-yellow-500';
        case 'red':
          return 'bg-chinese-red';
        case 'blue':
          return 'bg-blue-500';
        case 'gray':
        case 'white':
        default:
          return 'bg-gray-200 dark:bg-gray-700';
      }
    }
    
    // Otherwise derive from complianceStatus
    switch (month.complianceStatus) {
      case 'Compliant':
        return 'bg-green-500';
      case 'Non-Compliant':
        return 'bg-chinese-red';
      case 'Exempt':
        return 'bg-blue-500';
      case 'Not Required':
        return 'bg-gray-200 dark:bg-gray-700';
      default:
        return 'bg-gray-200 dark:bg-gray-700';
    }
  };

  const getTooltipText = (month: MonthData): string => {
    if (month.tooltip) {
      return month.tooltip;
    }
    
    if (month.year === 0 || month.month === 0) {
      return 'No data';
    }
    
    const status = month.complianceStatus || month.color || 'Unknown';
    return `${month.year}-${String(month.month).padStart(2, '0')}: ${status}`;
  };

  return (
    <div className={`flex gap-px ${className}`} role="progressbar" aria-label="12-month compliance timeline">
      {displayMonths.map((month, index) => (
        <div
          key={`${month.year}-${month.month}-${index}`}
          className={`w-3 h-3 rounded-sm ${getBlockColor(month)}`}
          title={getTooltipText(month)}
          data-testid={`progress-block-${index}`}
        />
      ))}
    </div>
  );
}
