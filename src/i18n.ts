import { createContext, useContext } from 'react';

export type Translate = (key: string, values?: Record<string, string | number>) => string;
export const english: Translate = (key, values) =>
  key.replace(/{{(\w+)}}/g, (match, name) => String(values?.[name] ?? match));
export const TranslationContext = createContext<Translate>(english);
export const useT = () => useContext(TranslationContext);
