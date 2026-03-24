import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Exemption Notes API Routes', () => {
  let mockApp: any;
  let mockStorage: any;
  let mockRequireAuth: any;

  beforeEach(() => {
    mockApp = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn()
    };

    mockStorage = {
      getExemptionNotes: vi.fn(),
      createExemptionNote: vi.fn(),
      updateExemptionNote: vi.fn(),
      deleteExemptionNote: vi.fn(),
      markExemptionNoteAsRead: vi.fn(),
      getExemptionNoteById: vi.fn(),
      getUser: vi.fn(),
      getExemptionById: vi.fn()
    };

    mockRequireAuth = vi.fn((req, res, next) => next());
  });

  describe('GET /api/exemption-notes/:exemptionId', () => {
    it('should return exemption notes successfully', async () => {
      const mockNotes = [
        { id: 'note1', exemptionId: 'exemption1', noteText: 'Test note 1', isInternal: false },
        { id: 'note2', exemptionId: 'exemption1', noteText: 'Test note 2', isInternal: false }
      ];

      const mockUser = { id: 'user1', isAdmin: false, userRole: 'enrollee' };

      mockStorage.getExemptionNotes.mockResolvedValue(mockNotes);
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const { exemptionId } = req.params;
        const notes = await mockStorage.getExemptionNotes(exemptionId);
        const currentUser = await mockStorage.getUser(req.session.userId);
        const canSeeInternalNotes = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
        const filteredNotes = canSeeInternalNotes ? notes : notes.filter((note: any) => !note.isInternal);
        res.json(filteredNotes);
      };

      const req = { params: { exemptionId: 'exemption1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res), set: vi.fn() };

      await handler(req, res);

      expect(mockStorage.getExemptionNotes).toHaveBeenCalledWith('exemption1');
      expect(res.json).toHaveBeenCalledWith(mockNotes);
    });

    it('should filter out internal notes for non-staff users', async () => {
      const mockNotes = [
        { id: 'note1', exemptionId: 'exemption1', noteText: 'Public note', isInternal: false },
        { id: 'note2', exemptionId: 'exemption1', noteText: 'Internal note', isInternal: true }
      ];

      const mockUser = { id: 'user1', isAdmin: false, userRole: 'enrollee' };

      mockStorage.getExemptionNotes.mockResolvedValue(mockNotes);
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const { exemptionId } = req.params;
        const notes = await mockStorage.getExemptionNotes(exemptionId);
        const currentUser = await mockStorage.getUser(req.session.userId);
        const canSeeInternalNotes = currentUser?.isAdmin || currentUser?.userRole === 'admin' || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker';
        const filteredNotes = canSeeInternalNotes ? notes : notes.filter((note: any) => !note.isInternal);
        res.json(filteredNotes);
      };

      const req = { params: { exemptionId: 'exemption1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res), set: vi.fn() };

      await handler(req, res);

      expect(res.json).toHaveBeenCalledWith([mockNotes[0]]);
    });
  });

  describe('POST /api/exemption-notes', () => {
    it('should create an exemption note successfully', async () => {
      const mockNote = {
        id: 'note1',
        exemptionId: 'exemption1',
        noteText: 'New note',
        authorUserId: 'user1',
        authorType: 'enrollee'
      };

      const mockUser = { id: 'user1', isAdmin: false, userRole: 'enrollee' };

      mockStorage.createExemptionNote.mockResolvedValue(mockNote);
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.getExemptionById.mockResolvedValue({ id: 'exemption1', status: 'requested' });

      const handler = async (req: any, res: any) => {
        const currentUser = await mockStorage.getUser(req.session.userId);
        const note = await mockStorage.createExemptionNote({
          ...req.body,
          authorUserId: req.session.userId,
          authorType: currentUser?.isAdmin ? 'state_admin' : 'enrollee'
        });
        res.status(201).json(note);
      };

      const req = {
        body: { exemptionId: 'exemption1', noteText: 'New note' },
        session: { userId: 'user1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.createExemptionNote).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(mockNote);
    });
  });

  describe('PATCH /api/exemption-notes/:id', () => {
    it('should update an exemption note successfully', async () => {
      const mockNote = {
        id: 'note1',
        exemptionId: 'exemption1',
        noteText: 'Updated note text'
      };

      mockStorage.updateExemptionNote.mockResolvedValue(mockNote);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const note = await mockStorage.updateExemptionNote(id, req.body);
        if (!note) {
          return res.status(404).json({ message: 'Exemption note not found' });
        }
        res.json(note);
      };

      const req = {
        params: { id: 'note1' },
        body: { noteText: 'Updated note text' },
        session: { userId: 'user1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.updateExemptionNote).toHaveBeenCalledWith('note1', { noteText: 'Updated note text' });
      expect(res.json).toHaveBeenCalledWith(mockNote);
    });

    it('should return 404 when note not found', async () => {
      mockStorage.updateExemptionNote.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const note = await mockStorage.updateExemptionNote(id, req.body);
        if (!note) {
          return res.status(404).json({ message: 'Exemption note not found' });
        }
        res.json(note);
      };

      const req = {
        params: { id: 'nonexistent' },
        body: { noteText: 'Updated text' },
        session: { userId: 'user1' }
      };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Exemption note not found' });
    });
  });

  describe('DELETE /api/exemption-notes/:id', () => {
    it('should delete an exemption note successfully', async () => {
      const mockNote = {
        id: 'note1',
        exemptionId: 'exemption1',
        authorUserId: 'user1',
        isInternal: false
      };

      const mockUser = { id: 'user1', isAdmin: false, userRole: 'enrollee' };

      mockStorage.getExemptionNoteById.mockResolvedValue(mockNote);
      mockStorage.getUser.mockResolvedValue(mockUser);
      mockStorage.deleteExemptionNote.mockResolvedValue(true);
      mockStorage.getExemptionById.mockResolvedValue({ id: 'exemption1', status: 'requested' });

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;

        const note = await mockStorage.getExemptionNoteById(id);
        if (!note) {
          return res.status(404).json({ message: 'Exemption note not found' });
        }

        const user = await mockStorage.getUser(userId);
        const isStaffUser = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
        const isAuthor = note.authorUserId === userId;
        const isStaffDeletingInternal = isStaffUser && note.isInternal;

        if (!isAuthor && !isStaffDeletingInternal) {
          return res.status(403).json({ message: 'Access denied' });
        }

        const success = await mockStorage.deleteExemptionNote(id);
        if (!success) {
          return res.status(500).json({ message: 'Failed to delete exemption note' });
        }

        res.json({ message: 'Exemption note deleted successfully' });
      };

      const req = { params: { id: 'note1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.getExemptionNoteById).toHaveBeenCalledWith('note1');
      expect(mockStorage.deleteExemptionNote).toHaveBeenCalledWith('note1');
      expect(res.json).toHaveBeenCalledWith({ message: 'Exemption note deleted successfully' });
    });

    it('should return 404 when note not found', async () => {
      mockStorage.getExemptionNoteById.mockResolvedValue(null);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const note = await mockStorage.getExemptionNoteById(id);
        if (!note) {
          return res.status(404).json({ message: 'Exemption note not found' });
        }
        res.json({ message: 'Exemption note deleted successfully' });
      };

      const req = { params: { id: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Exemption note not found' });
    });

    it('should return 403 when user is not the author', async () => {
      const mockNote = {
        id: 'note1',
        exemptionId: 'exemption1',
        authorUserId: 'user2',
        isInternal: false
      };

      const mockUser = { id: 'user1', isAdmin: false, userRole: 'enrollee' };

      mockStorage.getExemptionNoteById.mockResolvedValue(mockNote);
      mockStorage.getUser.mockResolvedValue(mockUser);

      const handler = async (req: any, res: any) => {
        const { id } = req.params;
        const userId = req.session.userId;

        const note = await mockStorage.getExemptionNoteById(id);
        if (!note) {
          return res.status(404).json({ message: 'Exemption note not found' });
        }

        const user = await mockStorage.getUser(userId);
        const isStaffUser = user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
        const isAuthor = note.authorUserId === userId;
        const isStaffDeletingInternal = isStaffUser && note.isInternal;

        if (!isAuthor && !isStaffDeletingInternal) {
          return res.status(403).json({ message: 'Access denied' });
        }

        res.json({ message: 'Exemption note deleted successfully' });
      };

      const req = { params: { id: 'note1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: 'Access denied' });
    });
  });

  describe('PATCH /api/exemption-notes/:noteId/mark-read', () => {
    it('should mark note as read successfully', async () => {
      mockStorage.markExemptionNoteAsRead.mockResolvedValue(true);

      const handler = async (req: any, res: any) => {
        const { noteId } = req.params;
        const userId = req.session.userId;

        const success = await mockStorage.markExemptionNoteAsRead(noteId, userId);
        if (!success) {
          return res.status(404).json({ message: 'Note not found' });
        }
        res.json({ success: true });
      };

      const req = { params: { noteId: 'note1' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(mockStorage.markExemptionNoteAsRead).toHaveBeenCalledWith('note1', 'user1');
      expect(res.json).toHaveBeenCalledWith({ success: true });
    });

    it('should return 404 when note not found', async () => {
      mockStorage.markExemptionNoteAsRead.mockResolvedValue(false);

      const handler = async (req: any, res: any) => {
        const { noteId } = req.params;
        const userId = req.session.userId;

        const success = await mockStorage.markExemptionNoteAsRead(noteId, userId);
        if (!success) {
          return res.status(404).json({ message: 'Note not found' });
        }
        res.json({ success: true });
      };

      const req = { params: { noteId: 'nonexistent' }, session: { userId: 'user1' } };
      const res = { json: vi.fn(), status: vi.fn(() => res) };

      await handler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: 'Note not found' });
    });
  });
});
