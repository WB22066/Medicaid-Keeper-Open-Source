import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import { trackPageView } from '../lib/analytics';

export const useAnalytics = () => {
  const [location] = useLocation();
  const prevLocationRef = useRef<string>(location);
  const hasTrackedInitial = useRef(false);
  
  useEffect(() => {
    const isNewPage = location !== prevLocationRef.current;
    const isInitialLoad = !hasTrackedInitial.current;
    
    if (isNewPage || isInitialLoad) {
      trackPageView(location);
      prevLocationRef.current = location;
      hasTrackedInitial.current = true;
    }
  }, [location]);
};
