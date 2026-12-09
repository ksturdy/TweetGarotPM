import React, { useState, useRef, useCallback } from 'react';
import SendIcon from '@mui/icons-material/Send';
import ImageIcon from '@mui/icons-material/Image';
import CloseIcon from '@mui/icons-material/Close';
import { getSocket } from '../../services/socket';
import { dmApi } from '../../services/directMessages';

interface MessageInputProps {
  conversationId: number;
  disabled?: boolean;
}

interface PendingImage {
  file: File;
  preview: string;
}

const MessageInput: React.FC<MessageInputProps> = ({ conversationId, disabled }) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const typingTimeout = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const emitTyping = useCallback((isTyping: boolean) => {
    const socket = getSocket();
    if (socket) socket.emit('dm:typing', { conversationId, isTyping });
  }, [conversationId]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    emitTyping(true);
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => emitTyping(false), 2000);
  };

  const attachImage = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const preview = URL.createObjectURL(file);
    setPendingImage(prev => {
      if (prev) URL.revokeObjectURL(prev.preview);
      return { file, preview };
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageItem = items.find(item => item.type.startsWith('image/'));
    if (!imageItem) return;
    e.preventDefault();
    const file = imageItem.getAsFile();
    if (file) attachImage(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) attachImage(file);
    e.target.value = '';
  };

  const removePendingImage = useCallback(() => {
    setPendingImage(prev => {
      if (prev) URL.revokeObjectURL(prev.preview);
      return null;
    });
  }, []);

  const handleSend = async () => {
    const body = text.trim();
    if (!body && !pendingImage) return;
    if (sending) return;

    const socket = getSocket();
    if (!socket) return;

    setSending(true);
    emitTyping(false);

    let attachmentUrl: string | undefined;
    let attachmentName: string | undefined;
    let attachmentType: string | undefined;

    if (pendingImage) {
      try {
        const res = await dmApi.uploadImage(pendingImage.file);
        attachmentUrl = res.data.url;
        attachmentName = res.data.name;
        attachmentType = res.data.type;
      } catch (err) {
        console.error('[MessageInput] Image upload failed:', err);
        setSending(false);
        return;
      }
    }

    socket.emit('dm:send', { conversationId, body, attachmentUrl, attachmentName, attachmentType }, (response: any) => {
      if (response?.ok) {
        setText('');
        removePendingImage();
        inputRef.current?.focus();
      } else {
        console.error('[MessageInput] Send failed:', response?.error);
      }
      setSending(false);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const canSend = (!!text.trim() || !!pendingImage) && !sending && !disabled;

  return (
    <div className="message-input-wrapper" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      {pendingImage && (
        <div className="message-input-image-preview">
          <img src={pendingImage.preview} alt="Attachment preview" className="message-input-preview-img" />
          <button className="message-input-remove-img" onClick={removePendingImage} title="Remove image">
            <CloseIcon fontSize="small" />
          </button>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <button
          className="message-attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || sending}
          title="Attach image"
        >
          <ImageIcon fontSize="small" />
        </button>
        <textarea
          ref={inputRef}
          className="message-input-textarea"
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={pendingImage ? 'Add a caption (optional)...' : 'Type a message or paste an image...'}
          rows={5}
          disabled={disabled || sending}
        />
        <button
          className="message-send-btn"
          onClick={handleSend}
          disabled={!canSend}
          title="Send"
        >
          <SendIcon fontSize="small" />
        </button>
      </div>
    </div>
  );
};

export default MessageInput;
