// ===== Input rules (zod) =====
// Never trust what the browser sends. Each schema describes what a valid form looks like,
// and validate() turns the problems into messages the page can show next to each field.
const { z } = require("zod");

const CATEGORIES = ["wallet", "phone", "keys", "bag", "documents", "electronics", "clothing", "other"];
const TYPES = ["lost", "found"];
const STATUSES = ["open", "returned"];

const text = (label, min, max) =>
    z.string({ error: `${label} is required.` })
        .trim()
        .min(1, `${label} is required.`)
        .min(min, `${label} must be at least ${min} characters.`)
        .max(max, `${label} must be at most ${max} characters.`);

// "2026-12-14": a real calendar day, not in the future
const pastDate = z.string({ error: "Date is required." })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-14.")
    .refine(value => {
        const day = new Date(value + "T00:00:00Z");
        return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
    }, "That date doesn't exist.")
    .refine(value => {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        return value < tomorrow;   // one day of slack for time zones
    }, "The date can't be in the future.");

const email = z.string({ error: "Email is required." }).trim().toLowerCase()
    .max(200, "Email is too long.")
    .pipe(z.email("Enter a valid email address."));

const newPassword = z.string({ error: "Password is required." })
    .min(8, "Password must be at least 8 characters.")
    .max(200, "Password is too long.");

const signupSchema = z.object({
    name: text("Name", 2, 60),
    email,
    password: newPassword
});

const loginSchema = z.object({
    email: z.string({ error: "Email is required." }).trim().toLowerCase().min(1, "Email is required."),
    password: z.string({ error: "Password is required." }).min(1, "Password is required.")
});

const forgotPasswordSchema = z.object({ email });

// The 6-digit code from the email; a pasted "123 456" works too
const resetPasswordSchema = z.object({
    email,
    code: z.string({ error: "Enter the 6-digit code." })
        .transform(value => value.replace(/\s+/g, ""))
        .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from the email.")),
    password: newPassword
});

const itemFields = {
    type: z.enum(TYPES, { error: "Choose lost or found." }),
    title: text("Title", 2, 80),
    category: z.enum(CATEGORIES, { error: "Choose a category." }),
    description: text("Description", 5, 1000),
    location: text("Location", 2, 120),
    happened_on: pastDate
};

const createItemSchema = z.object(itemFields);

// Editing: every field is optional, and the type can't change
const updateItemSchema = z.object({
    title: itemFields.title.optional(),
    category: itemFields.category.optional(),
    description: itemFields.description.optional(),
    location: itemFields.location.optional(),
    happened_on: itemFields.happened_on.optional(),
    status: z.enum(STATUSES, { error: "Status must be open or returned." }).optional(),
    remove_photo: z.enum(["true", "false"]).optional()
});

const listQuerySchema = z.object({
    type: z.enum(TYPES).default("found"),
    q: z.string().trim().max(100).optional().default(""),
    category: z.enum([...CATEGORIES, "all"]).default("all"),
    status: z.enum([...STATUSES, "all"]).default("open"),
    page: z.coerce.number().int().min(1).max(1000).default(1)
});

const messageSchema = z.object({
    body: text("Message", 1, 2000)
});

const idSchema = z.coerce.number().int().positive();

// Returns { data } when valid, or { error } with one message per field
function validate(schema, input) {
    const result = schema.safeParse(input ?? {});
    if (result.success) return { data: result.data };

    const fields = {};
    for (const issue of result.error.issues) {
        const key = issue.path.join(".") || "form";
        if (!fields[key]) fields[key] = issue.message;
    }
    return { error: { error: "Please check the highlighted fields.", fields } };
}

module.exports = {
    CATEGORIES, TYPES, STATUSES,
    signupSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema,
    createItemSchema, updateItemSchema, listQuerySchema, messageSchema, idSchema, validate
};
