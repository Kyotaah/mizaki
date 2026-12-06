export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Matches the codes the Worker generates and the database CHECK constraint accepts. */
export const VERIFICATION_CODE_REGEX = /^MIZAKI-[0-9A-F]{12}$/;

export interface AchievementInput {
  slug?: string;
  name?: string;
  description?: string;
  category?: string;
  rarity?: string;
  icon?: string;
  requirement_type?: string;
  requirement_value?: Record<string, unknown>;
  award_mode?: string;
  is_secret?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validUsername(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 3 &&
    value.length <= 20 &&
    /^[a-zA-Z0-9_]+$/.test(value)
  );
}

/**
 * Makes free-text safe to place inside a PostgREST `ilike` filter value.
 * Removes characters PostgREST treats as syntax (parentheses, commas, dots, wildcards,
 * quotes, backslashes, percent signs) and caps the length.
 */
export function sanitizeSearchTerm(value: string): string {
  return value
    .replace(/[(),.*"'\\%:&=?#+]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

const SUPPORTED_REQUIREMENT_TYPES = [
  "manual",
  "account_created",
  "profile_complete",
  "roblox_linked",
  "roblox_badge_count",
];

export function validAchievementInput(
  input: unknown,
  partial = false
): { data?: AchievementInput; error?: string } {
  if (!isRecord(input)) {
    return { error: "Invalid achievement data." };
  }

  const data: AchievementInput = {};

  if (!partial || "slug" in input) {
    if (
      typeof input.slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug) ||
      input.slug.length > 80
    ) {
      return { error: "Slug must use lowercase letters, numbers, and hyphens." };
    }
    data.slug = input.slug;
  }

  if (!partial || "name" in input) {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 100) {
      return { error: "Enter an achievement name (maximum 100 characters)." };
    }
    data.name = input.name.trim();
  }

  if ("description" in input || !partial) {
    if (
      input.description !== undefined &&
      (typeof input.description !== "string" || input.description.length > 1000)
    ) {
      return { error: "Description must be 1000 characters or fewer." };
    }
    data.description = typeof input.description === "string" ? input.description : "";
  }

  if ("category" in input || !partial) {
    if (
      input.category !== undefined &&
      (typeof input.category !== "string" || !input.category.trim() || input.category.length > 60)
    ) {
      return { error: "Enter a valid category." };
    }
    data.category = typeof input.category === "string" ? input.category.trim() : "Community";
  }

  if ("rarity" in input || !partial) {
    if (
      input.rarity !== undefined &&
      (typeof input.rarity !== "string" || !input.rarity.trim() || input.rarity.length > 40)
    ) {
      return { error: "Enter a valid rarity." };
    }
    data.rarity = typeof input.rarity === "string" ? input.rarity.trim() : "Common";
  }

  if ("icon" in input || !partial) {
    if (
      input.icon !== undefined &&
      (typeof input.icon !== "string" || !input.icon.trim() || input.icon.length > 1000)
    ) {
      return { error: "Icon must be a non-empty string." };
    }
    data.icon = typeof input.icon === "string" ? input.icon.trim() : "glyph:trophy";
  }

  if ("requirement_type" in input || !partial) {
    if (
      typeof input.requirement_type !== "string" ||
      !SUPPORTED_REQUIREMENT_TYPES.includes(input.requirement_type)
    ) {
      return { error: "Unsupported requirement type. Choose a supported MIZAKI requirement." };
    }
    data.requirement_type = input.requirement_type;
  }

  if ("requirement_value" in input || !partial) {
    if (input.requirement_value !== undefined && !isRecord(input.requirement_value)) {
      return { error: "Requirement value must be an object." };
    }
    data.requirement_value = isRecord(input.requirement_value) ? input.requirement_value : {};
  }

  if ("award_mode" in input || !partial) {
    if (input.award_mode !== "automatic" && input.award_mode !== "manual") {
      return { error: "Award mode must be automatic or manual." };
    }
    data.award_mode = input.award_mode;
  }

  if (
    partial &&
    ("requirement_type" in input || "award_mode" in input) &&
    (!("requirement_type" in input) || !("award_mode" in input))
  ) {
    return {
      error: "When changing a requirement type or award mode, submit both fields together.",
    };
  }

  if (data.requirement_type !== undefined && data.award_mode !== undefined) {
    const expectedAwardMode = data.requirement_type === "manual" ? "manual" : "automatic";

    if (data.award_mode !== expectedAwardMode) {
      return {
        error:
          data.requirement_type === "manual"
            ? "Manual requirements must use manual award mode."
            : "This requirement type must use automatic award mode.",
      };
    }
  }

  if (
    data.requirement_type === "roblox_badge_count" &&
    (!isRecord(data.requirement_value) ||
      !Number.isSafeInteger(data.requirement_value.count) ||
      Number(data.requirement_value.count) <= 0)
  ) {
    return { error: "Roblox badge count requirements need a positive whole-number count." };
  }

  for (const field of ["is_secret", "is_active"] as const) {
    if (field in input || !partial) {
      if (input[field] !== undefined && typeof input[field] !== "boolean") {
        return { error: `${field} must be true or false.` };
      }
      data[field] = typeof input[field] === "boolean" ? input[field] : field === "is_active";
    }
  }

  if ("sort_order" in input || !partial) {
    if (
      input.sort_order !== undefined &&
      (!Number.isInteger(input.sort_order) ||
        (input.sort_order as number) < 0 ||
        (input.sort_order as number) > 1000000)
    ) {
      return { error: "Sort order must be a whole number from 0 to 1,000,000." };
    }
    data.sort_order = typeof input.sort_order === "number" ? input.sort_order : 0;
  }

  return { data };
}
