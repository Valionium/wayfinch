import { emergencyCard, type EmergencyCard, type EmergencyCopy, type EmergencyFacts } from '../../core/engines/emergency.ts';

// Keep the screen's plain English data available immediately. The open panel can
// render the same position, time and map again if the language changes.
const sources = new WeakMap<EmergencyCard, EmergencyFacts>();

export function emergency(facts: EmergencyFacts) {
  const card = emergencyCard(facts);
  sources.set(card, facts);
  return card;
}

export function translatedEmergency(card: EmergencyCard, copy?: EmergencyCopy) {
  const facts = sources.get(card);
  return facts && copy ? emergencyCard(facts, copy) : card;
}
