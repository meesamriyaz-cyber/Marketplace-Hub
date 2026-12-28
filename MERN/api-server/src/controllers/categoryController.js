import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { isValidObjectId } from '../middlewares/security.js';

function pickCategoryPayload(body = {}) {
  const allowed = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 80) return { error: 'Invalid category name' };
    allowed.name = body.name.trim();
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.length > 400) return { error: 'Invalid category description' };
    allowed.description = body.description.trim();
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') return { error: 'Invalid isActive value' };
    allowed.isActive = body.isActive;
  }
  return { data: allowed };
}

export const listCategories = async (_req, res, next) => {
  try { res.json(await Category.find().sort({ name: 1 }).lean()); } catch (err) { next(err); }
};

export const createCategory = async (req, res, next) => {
  try {
    const { data, error } = pickCategoryPayload(req.body);
    if (error) return res.status(400).json({ error });
    if (!data.name) return res.status(400).json({ error: 'Category name is required.' });
    const category = await Category.create(data);
    res.status(201).json(category);
  } catch (err) {
    if (err?.code === 11000) return res.status(400).json({ error: 'A category with this name already exists.' });
    if (err?.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors).map((item) => item.message).join(' ') });
    next(err);
  }
};

export const updateCategory = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid category ID' });
    const { data, error } = pickCategoryPayload(req.body);
    if (error) return res.status(400).json({ error });
    const category = await Category.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true });
    if (!category) return res.status(404).json({ error: 'Category not found' });
    res.json(category);
  } catch (err) {
    if (err?.code === 11000) return res.status(400).json({ error: 'A category with this name already exists.' });
    if (err?.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors).map((item) => item.message).join(' ') });
    next(err);
  }
};

export const deleteCategory = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid category ID' });
    const category = await Category.findById(req.params.id).lean();
    if (!category) return res.status(404).json({ error: 'Category not found' });
    const productsUsingCategory = await Product.countDocuments({ category: category.name });
    if (productsUsingCategory > 0) return res.status(400).json({ error: `Cannot delete this category because ${productsUsingCategory} product(s) use it. Deactivate it instead.` });
    await Category.findByIdAndDelete(req.params.id);
    res.json({ message: 'Category deleted' });
  } catch (err) { next(err); }
};
