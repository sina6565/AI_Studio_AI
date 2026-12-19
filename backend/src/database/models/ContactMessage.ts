/**
 * Messages sent from the public site's contact forms (contact, support,
 * investment, developers, partners). Stored only; nothing is emailed.
 */
import { Schema, model } from 'mongoose';

export const CONTACT_TOPICS = ['contact', 'support', 'investment', 'developers', 'partners'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export interface IContactMessage {
  topic: ContactTopic;
  name: string;
  email: string;
  organization?: string;
  subject?: string;
  message: string;
  language: 'en' | 'fa';
  status: 'new' | 'read' | 'archived';
  /** sha256 of the client IP with a server salt: spots abuse without keeping the raw IP. */
  ipHash?: string;
  userAgent?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const contactMessageSchema = new Schema<IContactMessage>(
  {
    topic: { type: String, enum: CONTACT_TOPICS, required: true, index: true },
    name: { type: String, required: true, maxlength: 120 },
    email: { type: String, required: true, maxlength: 254 },
    organization: { type: String, maxlength: 160 },
    subject: { type: String, maxlength: 200 },
    message: { type: String, required: true, maxlength: 4000 },
    language: { type: String, enum: ['en', 'fa'], default: 'en' },
    status: { type: String, enum: ['new', 'read', 'archived'], default: 'new', index: true },
    ipHash: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);

contactMessageSchema.index({ createdAt: -1 });

export default model<IContactMessage>('ContactMessage', contactMessageSchema);
