// CRUD surface for /api/tasks. Mounted by index.js as: app.use('/api/tasks', taskRoutes)
import { Router } from 'express';
import {
  ToolNotFoundError,
  ToolValidationError,
  completeTask,
  createTask,
  deleteTask,
  getTasks,
  updateTask,
} from '../tools/taskTools.js';

const router = Router();

/** Map tool errors onto HTTP status codes; anything else bubbles to the error handler. */
function fail(res, error) {
  if (error instanceof ToolValidationError) {
    return res.status(400).json({ error: error.message, code: error.code });
  }
  if (error instanceof ToolNotFoundError) {
    return res.status(404).json({ error: error.message, code: error.code });
  }
  console.error('[tasks] unexpected error:', error);
  return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
}

// GET /api/tasks?status=pending&priority=high
router.get('/', (req, res) => {
  try {
    res.json(
      getTasks({ status: req.query.status, priority: req.query.priority }, req.profileId),
    );
  } catch (error) {
    fail(res, error);
  }
});

// POST /api/tasks  { title, description?, priority?, dueDate?, estimatedMinutes?, source? }
router.post('/', (req, res) => {
  try {
    const { task } = createTask(req.body ?? {}, req.profileId);
    res.status(201).json({ task });
  } catch (error) {
    fail(res, error);
  }
});

// PATCH /api/tasks/:id
router.patch('/:id', (req, res) => {
  try {
    const { id, ...changes } = req.body ?? {};
    const bodyId = id === undefined ? req.params.id : id;
    const { task } = updateTask({ ...changes, id: bodyId }, req.profileId);
    res.json({ task });
  } catch (error) {
    fail(res, error);
  }
});

// POST /api/tasks/:id/complete
router.post('/:id/complete', (req, res) => {
  try {
    res.json(completeTask({ id: req.params.id }, req.profileId));
  } catch (error) {
    fail(res, error);
  }
});

// DELETE /api/tasks/:id
router.delete('/:id', (req, res) => {
  try {
    res.json(deleteTask({ id: req.params.id }, req.profileId));
  } catch (error) {
    fail(res, error);
  }
});

export default router;
