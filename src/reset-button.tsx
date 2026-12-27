import { ButtonItem, ConfirmModal, PanelSectionRow, showModal } from "@decky/ui";

import { resetSettings, Settings } from "./api";
import { KeepAll } from "./keep-all";
import { strings } from "./strings";

// Puts every setting back to its default after a confirmation. At the bottom of the panel and of the settings view.
export function ResetButton({ onReset }: { onReset(settings: Settings): void }) {
  const confirm = () =>
    showModal(
      <ConfirmModal
        strTitle={strings.resetButton}
        strDescription={<KeepAll>{strings.resetDescription}</KeepAll>}
        strOKButtonText={strings.resetConfirm}
        strCancelButtonText={strings.cancel}
        onOK={() => resetSettings().then(onReset)}
      />,
    );

  return (
    <PanelSectionRow>
      <ButtonItem layout="below" onClick={confirm}>
        {strings.resetButton}
      </ButtonItem>
    </PanelSectionRow>
  );
}
