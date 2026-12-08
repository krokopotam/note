/**
 * The conversation that belongs to a document: reading it, saying something to the
 * people in it, and sending a picture the same way the chat window does.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CHAT_POLL_MS } from '@note/shared/manifest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceChat } from './WorkspaceChat';
import { chatApi } from '../chat/chatApi';
import { shrinkPicture } from '../../shared/pictures';
import { stubViewport, clearViewportStub } from '../../test/viewport';
import type { Message } from '../../api/types';

vi.mock('../chat/chatApi', () => ({
  chatApi: {
    messages: vi.fn(),
    send: vi.fn(),
    uploadAttachment: vi.fn(),
  },
  attachmentUrl: (attachment: { id: number }) => `/api/chat/attachments/${attachment.id}`,
}));

vi.mock('../../shared/pictures', () => ({
  shrinkPicture: vi.fn(async (file: File) => file),
  shouldShrink: vi.fn(() => false),
  formatKilo: vi.fn(() => '1 kB'),
}));

const api = vi.mocked(chatApi);

const message = (id: number, overrides: Partial<Message> = {}): Message => ({
  id,
  conversation_id: 77,
  author_id: 5,
  author_name: 'ola',
  body: `zdanie ${id}`,
  created_at: '2026-01-05T10:00:00.000Z',
  edited_at: null,
  from_me: false,
  editable_until: '2026-01-05T10:05:00.000Z',
  can_edit: false,
  deleted: false,
  attachments: [],
  ...overrides,
});

const attachment = {
  id: 91,
  conversation_id: 77,
  message_id: 4,
  file_name: 'rzeka.png',
  mime: 'image/png',
  size: 40_000,
  created_at: '2026-01-05T10:00:00.000Z',
};

const picture = (name = 'rzeka.png', bytes = 4_000) => new File([new Uint8Array(bytes)], name, { type: 'image/png' });

/** The hidden file input behind the „Obraz” label. */
const fileInput = () => screen.getByTestId('chat-picture') as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  stubViewport(1280);
  api.messages.mockResolvedValue({ items: [], watermark: 'W1' });
});

afterEach(() => {
  vi.useRealTimers();
  clearViewportStub();
});

/*
 * Ten panel drukowal wiadomosci jako czyste litery: w oknie Czatomow w adres
 * dao sie klikna, a w tym samym zdaniu pokazanym obok dokumentu — nie.
 */
describe('adres w rozmowie dokumentu', () => {
  it('makes a link out of an address in a message and opens it in a new tab', async () => {
    api.messages.mockResolvedValue({
      items: [message(1, { body: 'sprawdz https://wincyj.pl/plan wieczorem' })],
      watermark: 'W1',
    });

    render(<WorkspaceChat conversationId={77} />);

    const link = await screen.findByRole('link', { name: 'https://wincyj.pl/plan' });
    expect(link).toHaveAttribute('href', 'https://wincyj.pl/plan');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // Zdanie zostaje w calosci — link jest tylko jego kawalkiem.
    expect(link.parentElement?.textContent).toBe('sprawdz https://wincyj.pl/plan wieczorem');
  });

  it('gives a bare www. an address to travel on, keeping the letters', async () => {
    api.messages.mockResolvedValue({ items: [message(1, { body: 'strona www.to.pl/x' })], watermark: 'W1' });

    render(<WorkspaceChat conversationId={77} />);

    const link = await screen.findByRole('link', { name: 'www.to.pl/x' });
    expect(link).toHaveAttribute('href', 'https://www.to.pl/x');
  });

  it('links an address in a person’s own line as well', async () => {
    api.messages.mockResolvedValue({
      items: [message(1, { from_me: true, body: 'wrzucilem http://192.168.0.1:8080/x' })],
      watermark: 'W1',
    });

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByRole('link', { name: 'http://192.168.0.1:8080/x' })).toBeInTheDocument();
  });

  it('keeps a bracket the address carries with it', async () => {
    api.messages.mockResolvedValue({
      items: [message(1, { body: 'https://pl.wikipedia.org/wiki/Kot_(zwierze)' })],
      watermark: 'W1',
    });

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByRole('link', { name: 'https://pl.wikipedia.org/wiki/Kot_(zwierze)' })).toHaveAttribute(
      'href',
      'https://pl.wikipedia.org/wiki/Kot_(zwierze)',
    );
  });

  it('leaves a plain sentence alone', async () => {
    api.messages.mockResolvedValue({ items: [message(1, { body: 'dopisze naglowek' })], watermark: 'W1' });

    render(<WorkspaceChat conversationId={77} />);

    await screen.findByText('dopisze naglowek');
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('czytanie rozmowy dokumentu', () => {
  it('shows what the people wrote', async () => {
    api.messages.mockResolvedValue({
      items: [message(1, { body: 'dopiszę nagłówek' }), message(2, { from_me: true, author_name: 'ala' })],
      watermark: 'W1',
    });

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByText('dopiszę nagłówek')).toBeInTheDocument();
    expect(screen.getByText('ala')).toBeInTheDocument();
    expect(api.messages).toHaveBeenCalledWith(77, undefined);
  });

  it('says there is nothing there yet', async () => {
    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByText('Napisz pierwsze zdanie do tych osób.')).toBeInTheDocument();
  });

  it('asks again with the cursor it was given, so corrections arrive too', async () => {
    api.messages
      .mockResolvedValueOnce({ items: [message(1, { body: 'pierwotnie' })], watermark: 'W2' })
      .mockResolvedValueOnce({ items: [message(1, { body: 'poprawione' })], watermark: 'W3' });

    // The clock is borrowed before the window opens, so the interval it starts
    // belongs to that clock — and `act` stands in for the waiting `findBy` would do.
    vi.useFakeTimers();
    render(<WorkspaceChat conversationId={77} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('pierwotnie')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_POLL_MS + 50);
    });

    expect(api.messages).toHaveBeenLastCalledWith(77, 'W2');
    expect(screen.getByText('poprawione')).toBeInTheDocument();
  });

  it('hides the words of a message somebody deleted', async () => {
    api.messages.mockResolvedValue({ items: [message(1, { deleted: true, body: 'sekret' })], watermark: 'W1' });

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByText('wiadomość usunięta')).toBeInTheDocument();
    expect(screen.queryByText('sekret')).not.toBeInTheDocument();
  });

  it('draws a picture that came with a message', async () => {
    api.messages.mockResolvedValue({
      items: [message(1, { body: '', attachments: [attachment] })],
      watermark: 'W1',
    });

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByAltText('rzeka.png')).toHaveAttribute('src', '/api/chat/attachments/91');
  });

  it('says when the thread could not be read', async () => {
    api.messages.mockRejectedValue(new Error('Serwer nie odpowiada.'));

    render(<WorkspaceChat conversationId={77} />);

    expect(await screen.findByText('Serwer nie odpowiada.')).toBeInTheDocument();
  });

  it('starts over when the window moves to another document', async () => {
    const { rerender } = render(<WorkspaceChat conversationId={77} />);
    await screen.findByTestId('chat-thread');

    api.messages.mockResolvedValue({ items: [message(9, { body: 'z innego dokumentu' })], watermark: 'W9' });
    rerender(<WorkspaceChat conversationId={88} />);

    expect(await screen.findByText('z innego dokumentu')).toBeInTheDocument();
    expect(api.messages).toHaveBeenLastCalledWith(88, undefined);
  });
});

describe('mowienie do osob w dokumencie', () => {
  it('sends a line and puts it in the thread at once', async () => {
    api.send.mockResolvedValue(message(3, { from_me: true, body: 'już poprawiam' }));
    render(<WorkspaceChat conversationId={77} />);

    fireEvent.change(screen.getByLabelText('Wiadomość'), { target: { value: '  już poprawiam  ' } });
    fireEvent.click(screen.getByTestId('chat-send'));

    await waitFor(() => expect(api.send).toHaveBeenCalledWith(77, 'już poprawiam'));
    expect(await screen.findByText('już poprawiam')).toBeInTheDocument();
    expect(screen.getByLabelText('Wiadomość')).toHaveValue('');
  });

  it('does not send an empty line', async () => {
    render(<WorkspaceChat conversationId={77} />);

    await screen.findByTestId('chat-thread');
    expect(screen.getByTestId('chat-send')).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Wiadomość'), { target: { value: '   ' } });
    expect(screen.getByTestId('chat-send')).toBeDisabled();
  });

  it('shrinks a picture before it leaves the browser', async () => {
    const file = picture();
    vi.mocked(shrinkPicture).mockResolvedValue(file);
    api.uploadAttachment.mockResolvedValue(attachment);
    api.send.mockResolvedValue(message(4, { from_me: true, body: 'zobacz rzekę', attachments: [attachment] }));

    render(<WorkspaceChat conversationId={77} />);
    await screen.findByTestId('chat-thread');

    fireEvent.change(fileInput(), { target: { files: [file] } });

    await waitFor(() => expect(shrinkPicture).toHaveBeenCalledWith(file));
    expect(screen.getByTestId('chat-pending')).toHaveTextContent('rzeka.png');

    fireEvent.change(screen.getByLabelText('Wiadomość'), { target: { value: 'zobacz rzekę' } });
    fireEvent.click(screen.getByTestId('chat-send'));

    await waitFor(() => expect(api.uploadAttachment).toHaveBeenCalledWith(77, file));
    expect(api.send).toHaveBeenCalledWith(77, 'zobacz rzekę', [91]);
  });

  it('gives the picture back before sending, if that is what the person wants', async () => {
    const file = picture();
    vi.mocked(shrinkPicture).mockResolvedValue(file);
    render(<WorkspaceChat conversationId={77} />);

    fireEvent.change(fileInput(), { target: { files: [file] } });
    await screen.findByTestId('chat-pending');

    fireEvent.click(screen.getByRole('button', { name: 'Rezygnacja z obrazu' }));

    expect(screen.queryByTestId('chat-pending')).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-send')).toBeDisabled();
  });

  it('turns down a picture too big to even try', async () => {
    // One byte over the limit the browser is willing to shrink.
    const huge = { name: 'gigant.png', size: 41 * 1024 * 1024, type: 'image/png' } as File;

    render(<WorkspaceChat conversationId={77} />);
    await screen.findByTestId('chat-thread');

    fireEvent.change(fileInput(), { target: { files: [huge] } });

    await waitFor(() => expect(screen.getByText(/gigant.png.*za dużo/)).toBeInTheDocument());
    expect(shrinkPicture).not.toHaveBeenCalled();
    expect(screen.queryByTestId('chat-pending')).not.toBeInTheDocument();
  });

  it('lights the document tab when somebody writes while the thread is off screen', async () => {
    const onIncoming = vi.fn();
    api.messages
      .mockResolvedValueOnce({ items: [message(1, { body: 'było przedtem' })], watermark: 'W1' })
      .mockResolvedValueOnce({ items: [message(2, { body: 'napisane, gdy patrzę na dokument' })], watermark: 'W2' });

    vi.useFakeTimers();
    render(<WorkspaceChat conversationId={77} visible={false} hidden onIncoming={onIncoming} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // To, co już czekało, nie jest „nowe” — licznik zapala się od teraz.
    expect(onIncoming).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_POLL_MS + 50);
    });

    expect(onIncoming).toHaveBeenCalledWith(1);
  });

  it('counts the first line of a conversation that was empty until now', async () => {
    const onIncoming = vi.fn();
    api.messages
      .mockResolvedValueOnce({ items: [], watermark: 'W1' })
      .mockResolvedValueOnce({ items: [message(1, { body: 'pierwsza wiadomość' })], watermark: 'W2' });

    vi.useFakeTimers();
    render(<WorkspaceChat conversationId={77} visible={false} hidden onIncoming={onIncoming} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_POLL_MS + 50);
    });

    expect(onIncoming).toHaveBeenCalledWith(1);
  });

  it('stays dark for a line the person wrote themselves and for a deletion', async () => {
    const onIncoming = vi.fn();
    api.messages
      .mockResolvedValueOnce({ items: [], watermark: 'W1' })
      .mockResolvedValueOnce({
        items: [message(2, { from_me: true, body: 'własne' }), message(3, { deleted: true })],
        watermark: 'W2',
      });

    vi.useFakeTimers();
    render(<WorkspaceChat conversationId={77} visible={false} hidden onIncoming={onIncoming} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_POLL_MS + 50);
    });

    expect(onIncoming).not.toHaveBeenCalled();
  });

  it('says nothing when the thread is on screen while the news arrive', async () => {
    const onIncoming = vi.fn();
    api.messages
      .mockResolvedValueOnce({ items: [], watermark: 'W1' })
      .mockResolvedValueOnce({ items: [message(2, { body: 'widać mnie' })], watermark: 'W2' });

    vi.useFakeTimers();
    render(<WorkspaceChat conversationId={77} visible onIncoming={onIncoming} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_POLL_MS + 50);
    });

    expect(onIncoming).not.toHaveBeenCalled();
    expect(screen.getByText('widać mnie')).toBeInTheDocument();
  });

  it('says so when the message did not go out', async () => {
    api.send.mockRejectedValue(new Error('Nie udało się wysłać.'));
    render(<WorkspaceChat conversationId={77} />);

    fireEvent.change(screen.getByLabelText('Wiadomość'), { target: { value: 'halo' } });
    fireEvent.click(screen.getByTestId('chat-send'));

    expect(await screen.findByText('Nie udało się wysłać.')).toBeInTheDocument();
    // The words stay where they were typed, so nothing has to be written again.
    expect(screen.getByLabelText('Wiadomość')).toHaveValue('halo');
  });
});
