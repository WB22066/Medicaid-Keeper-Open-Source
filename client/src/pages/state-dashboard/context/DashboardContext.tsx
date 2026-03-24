import { createContext, useContext, useState, ReactNode } from "react";
import type { Enrollee, StateExemption } from "../types";

interface DashboardContextType {
  // Selected enrollee for compliance review modal
  selectedEnrollee: Enrollee | null;
  setSelectedEnrollee: (enrollee: Enrollee | null) => void;
  
  // Selected month/year for filtering
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  
  // Dialog states
  showEnrolleeDetails: boolean;
  setShowEnrolleeDetails: (show: boolean) => void;
  
  showExemptionDialog: boolean;
  setShowExemptionDialog: (show: boolean) => void;
  
  selectedExemption: StateExemption | null;
  setSelectedExemption: (exemption: StateExemption | null) => void;
  
  showExportDialog: boolean;
  setShowExportDialog: (show: boolean) => void;
}

const DashboardContext = createContext<DashboardContextType | undefined>(undefined);

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [selectedEnrollee, setSelectedEnrollee] = useState<Enrollee | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  
  const [showEnrolleeDetails, setShowEnrolleeDetails] = useState(false);
  const [showExemptionDialog, setShowExemptionDialog] = useState(false);
  const [selectedExemption, setSelectedExemption] = useState<StateExemption | null>(null);
  const [showExportDialog, setShowExportDialog] = useState(false);

  return (
    <DashboardContext.Provider
      value={{
        selectedEnrollee,
        setSelectedEnrollee,
        selectedMonth,
        setSelectedMonth,
        showEnrolleeDetails,
        setShowEnrolleeDetails,
        showExemptionDialog,
        setShowExemptionDialog,
        selectedExemption,
        setSelectedExemption,
        showExportDialog,
        setShowExportDialog,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (context === undefined) {
    throw new Error("useDashboard must be used within a DashboardProvider");
  }
  return context;
}
