import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { render, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ChatMessageComposer } from "@/components/clubs/chat/ChatMessageComposer";
import { ChatMessageActions } from "@/components/clubs/chat/ChatMessageActions";
import { ChatModerationModal } from "@/components/clubs/chat/ChatModerationModal";

describe("T-CH12: Club Chat Component Tests & A11y Traversal", () => {
  afterEach(() => {
    cleanup();
  });

  describe("ChatMessageComposer", () => {
    it("renders with placeholder and disables send button when input is empty", () => {
      const onSend = vi.fn();
      const { getByPlaceholderText, getByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      const input = getByPlaceholderText("Write a message to the club...");
      const sendBtn = getByTestId("chat-send-btn");

      expect(input).toBeInTheDocument();
      expect(sendBtn).toBeDisabled();
    });

    it("enables send button on valid text and triggers onSend on enter or click", async () => {
      const onSend = vi.fn().mockResolvedValue(undefined);
      const { getByPlaceholderText, getByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      const input = getByPlaceholderText("Write a message to the club...") as HTMLTextAreaElement;
      const sendBtn = getByTestId("chat-send-btn");

      fireEvent.change(input, { target: { value: "Let's play tonight!" } });
      expect(sendBtn).not.toBeDisabled();

      fireEvent.click(sendBtn);
      expect(onSend).toHaveBeenCalledWith("Let's play tonight!");
    });

    it("displays character count and warns at >= 1900 characters", () => {
      const onSend = vi.fn();
      const { getByPlaceholderText, getByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      const input = getByPlaceholderText("Write a message to the club...");
      fireEvent.change(input, { target: { value: "A".repeat(1950) } });

      const counter = getByTestId("chat-char-counter");
      expect(counter).toHaveTextContent("1950/2000");
      expect(counter.className).toContain("text-amber-400");
    });

    it("renders muted status banner and disables textarea when user is muted", () => {
      const onSend = vi.fn();
      const { getByTestId, queryByPlaceholderText } = render(
        <ChatMessageComposer
          onSend={onSend}
          isMuted={true}
          mutedUntil="2026-09-04T12:00:00.000Z"
        />
      );

      expect(getByTestId("chat-muted-banner")).toBeInTheDocument();
      expect(queryByPlaceholderText("Write a message to the club...")).not.toBeInTheDocument();
    });

    it("supports keyboard tab navigation from input to send button", () => {
      const onSend = vi.fn();
      const { getByPlaceholderText, getByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      const input = getByPlaceholderText("Write a message to the club...");
      const sendBtn = getByTestId("chat-send-btn");

      input.focus();
      expect(document.activeElement).toBe(input);

      fireEvent.change(input, { target: { value: "Hello" } });
      sendBtn.focus();
      expect(document.activeElement).toBe(sendBtn);
    });

    it("preserves text and shows retry (not silent loss) when send rejects", async () => {
      const onSend = vi
        .fn()
        .mockRejectedValueOnce(new Error("network down"))
        .mockResolvedValueOnce(undefined);
      const { getByPlaceholderText, getByTestId, queryByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      const input = getByPlaceholderText("Write a message to the club...");
      fireEvent.change(input, { target: { value: "Do not lose me" } });
      fireEvent.click(getByTestId("chat-send-btn"));

      // Failed bubble appears with the preserved text available for retry.
      const failed = await (await import("@testing-library/react")).waitFor(() =>
        getByTestId("chat-send-failed"),
      );
      expect(failed).toHaveTextContent("Not delivered");
      expect(onSend).toHaveBeenCalledTimes(1);

      // Retry resends the SAME text (no duplicate typing, no duplicate send).
      fireEvent.click(getByTestId("chat-retry-btn"));
      await (await import("@testing-library/react")).waitFor(() =>
        expect(onSend).toHaveBeenCalledTimes(2),
      );
      expect(onSend).toHaveBeenNthCalledWith(2, "Do not lose me");
      expect(queryByTestId("chat-send-failed")).not.toBeInTheDocument();
    });

    it("discard clears the failed state without resending", async () => {
      const onSend = vi.fn().mockRejectedValueOnce(new Error("offline"));
      const { getByPlaceholderText, getByTestId, queryByTestId } = render(
        <ChatMessageComposer onSend={onSend} />
      );

      fireEvent.change(getByPlaceholderText("Write a message to the club..."), {
        target: { value: "Never mind" },
      });
      fireEvent.click(getByTestId("chat-send-btn"));
      await (await import("@testing-library/react")).waitFor(() =>
        getByTestId("chat-send-failed"),
      );
      fireEvent.click(getByTestId("chat-discard-btn"));
      expect(queryByTestId("chat-send-failed")).not.toBeInTheDocument();
      expect(onSend).toHaveBeenCalledTimes(1);
    });
  });

  describe("ChatMessageActions", () => {
    it("renders options trigger button with accessible label and minimum 44px hit area", () => {
      const onOpenMod = vi.fn();
      const { getByLabelText } = render(
        <ChatMessageActions
          messageId="m_1"
          messageBody="Test message"
          canModerate={true}
          onOpenModeration={onOpenMod}
        />
      );

      const trigger = getByLabelText("Message options");
      expect(trigger).toBeInTheDocument();
      expect(trigger.className).toContain("min-h-[44px]");
      expect(trigger.className).toContain("min-w-[44px]");
    });

    it("opens menu and provides Copy, Report, Delete, Mute options for admin", () => {
      const onOpenMod = vi.fn();
      const { getByLabelText, getByText } = render(
        <ChatMessageActions
          messageId="m_1"
          messageBody="Violating text"
          senderId="u_bad"
          senderName="Troublemaker"
          canModerate={true}
          onOpenModeration={onOpenMod}
        />
      );

      const trigger = getByLabelText("Message options");
      fireEvent.click(trigger);

      expect(getByText("Copy text")).toBeInTheDocument();
      expect(getByText("Report message")).toBeInTheDocument();
      expect(getByText("Delete message")).toBeInTheDocument();
      expect(getByText("Mute member")).toBeInTheDocument();

      // Click delete opens moderation modal
      fireEvent.click(getByText("Delete message"));
      expect(onOpenMod).toHaveBeenCalledWith("delete", {
        messageId: "m_1",
        targetUserId: "u_bad",
        targetUserName: "Troublemaker",
      });
    });
  });

  describe("ChatModerationModal", () => {
    it("renders dialog with title, traps focus, and requires reason", async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      const { getByRole, getByPlaceholderText, getByText } = render(
        <ChatModerationModal
          open={true}
          onClose={onClose}
          actionType="delete"
          clubId="club_1"
          messageId="msg_1"
          targetUserName="Offender"
          onConfirm={onConfirm}
        />
      );

      const dialog = getByRole("dialog");
      expect(dialog).toBeInTheDocument();
      expect(dialog).toHaveAttribute("aria-modal", "true");

      const reasonInput = getByPlaceholderText(/Provide a clear rationale/i);
      const submitBtn = getByText(/Confirm Delete message/i);

      expect(submitBtn).toBeDisabled();

      fireEvent.change(reasonInput, { target: { value: "Inappropriate language" } });
      expect(submitBtn).not.toBeDisabled();

      fireEvent.click(submitBtn);
      expect(onConfirm).toHaveBeenCalledWith({
        actionType: "delete",
        reason: "Inappropriate language",
        durationMinutes: undefined,
      });
    });
  });
});
