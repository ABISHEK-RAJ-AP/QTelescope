import React from 'react';
import { QuantumHubHero } from '@/components/ui/quantum-hub-hero';

/** Animated hub — cloud, on-prem, simulator, ion → Q-TeleScope (from quantum-hub craft). */
export function OnboardingConnectivityIllustration() {
  return (
    <QuantumHubHero
      className="onboarding-hub-hero"
      logoSrc="/brand/q-mark.png"
    />
  );
}