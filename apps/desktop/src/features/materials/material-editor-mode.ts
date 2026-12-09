import { createContext, useContext } from "react";

export type MaterialEditorMode = {
  readOnly: boolean;
};

const MaterialEditorModeContext = createContext<MaterialEditorMode>({ readOnly: false });

export const MaterialEditorModeProvider = MaterialEditorModeContext.Provider;

export function useMaterialEditorMode() {
  return useContext(MaterialEditorModeContext);
}
