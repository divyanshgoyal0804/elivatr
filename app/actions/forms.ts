"use server";

import { handleCareer, handleContact, type FormState } from "@/lib/forms/handle";
import { baseDeps } from "@/lib/forms/server";

export async function submitContact(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleContact(formData, await baseDeps("contact"));
}

export async function submitCareer(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleCareer(formData, await baseDeps("career"));
}
