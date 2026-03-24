import { useLocation } from "wouter";
import { useEffect } from "react";

/**
 * FocusHandler component for accessibility
 * 
 * Automatically moves focus to the main content after route changes
 * to ensure screen readers announce new page content during navigation.
 * 
 * This component should be placed inside the router in App.tsx
 * so it runs on every navigation change.
 */
function FocusHandler() {
  const [location] = useLocation();
  
  useEffect(() => {
    const main = document.getElementById("main-content");
    if (main) {
      main.setAttribute("tabindex", "-1");
      // Focus without scrolling to prevent unwanted scroll behavior
      requestAnimationFrame(() => {
        main.focus({ preventScroll: true });
      });
    }
  }, [location]);
  
  return null;
}

export default FocusHandler;