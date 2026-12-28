import { ContactRequest } from '../models/ContactRequest.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const optionalString = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);

export const createContactRequest = async (req, res) => {
  const { name, email, company, phone, projectType, budget, message } = req.body || {};

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.trim().length > 200) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  if (typeof message !== 'string' || !message.trim() || message.trim().length > 4000) {
    return res.status(400).json({ error: 'Please tell us a bit about what you need' });
  }

  const contactRequest = await ContactRequest.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    company: optionalString(company, 160),
    phone: optionalString(phone, 40),
    projectType: optionalString(projectType, 120),
    budget: optionalString(budget, 80),
    message: message.trim(),
  });

  return res.status(201).json({
    message: 'Thanks — we received your requirements and will be in touch shortly.',
    id: contactRequest._id.toString(),
  });
};

export const listContactRequests = async (_req, res) => {
  const requests = await ContactRequest.find({}).sort({ createdAt: -1 }).lean();
  return res.json(requests.map((item) => ({ ...item, _id: item._id.toString() })));
};
