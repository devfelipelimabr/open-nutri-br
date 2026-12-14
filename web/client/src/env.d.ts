/// <reference types="vite/client" />

declare module '*.css';
declare module '@expo/vector-icons' {
  export const Ionicons: { glyphMap: Record<string, unknown> };
}
declare module 'react-native' {
  export const Platform: { OS: string };
  export type TextStyle = Record<string, unknown>;
  export type ViewStyle = Record<string, unknown>;
}
