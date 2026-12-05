import * as React from "react";

/**
 * Inbox preview text. Replaces @react-email's <Preview>, which pads the
 * preheader with ~150 zero-width/format characters (shows up as junk runs in
 * the HTML and in some clients' previews). A short hidden block does the job.
 */
export const Preview: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const text = React.Children.toArray(children).join("").replace(/\s+/g, " ").trim().slice(0, 140);
  return (
    <div
      data-skip-in-text="true"
      style={{ display: "none", overflow: "hidden", lineHeight: "1px", opacity: 0, maxHeight: 0, maxWidth: 0 }}
    >
      {text}
    </div>
  );
};
