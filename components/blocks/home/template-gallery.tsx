import Image from "next/image";

import { useTranslation } from "@/components/layout/locale-provider";

const templates = [
  {
    "id": "poster",
    "title": "Poster",
    "description": "Make a statement with a striking poster."
  },
  {
    "id": "interior_design",
    "title": "Interior design",
    "description": "Explore a new look for your space."
  },
  {
    "id": "logo",
    "title": "Logo",
    "description": "Give your brand a distinctive identity."
  },
  {
    "id": "illustration",
    "title": "Illustration",
    "description": "Bring a story or idea to life."
  },
  {
    "id": "headshot",
    "title": "Headshot",
    "description": "Create a polished portrait from your photo."
  },
  {
    "id": "icon",
    "title": "Icon",
    "description": "Explore a cohesive set of visual symbols."
  },
  {
    "id": "product_photo",
    "title": "Product photo",
    "description": "Showcase your product in the right setting."
  },
  {
    "id": "merch",
    "title": "Merch",
    "description": "Picture your design on everyday products."
  },
  {
    "id": "infographic",
    "title": "Infographic",
    "description": "Turn information into a clear visual story."
  },
  {
    "id": "flyer",
    "title": "Flyer",
    "description": "Spread the word about your next event."
  },
  {
    "id": "book_cover",
    "title": "Book cover",
    "description": "Set the tone for your next story."
  },
  {
    "id": "app_mockup",
    "title": "App mockup",
    "description": "Visualize an interface for your app idea."
  },
  {
    "id": "packaging",
    "title": "Packaging",
    "description": "Explore how your product could be packaged."
  },
  {
    "id": "advertisement",
    "title": "Advertisement",
    "description": "Create a campaign image that stands out."
  },
  {
    "id": "thumbnail",
    "title": "Thumbnail",
    "description": "Give your next video an eye-catching cover."
  },
  {
    "id": "website_mockup",
    "title": "Website mockup",
    "description": "Explore a visual direction for your website."
  }
];

export function TemplateGallery({ onSelect }: { onSelect?: (id: string) => void }) {
  const t = useTranslation();
  return (
    <section aria-labelledby="templates-heading" className="px-4 pb-12 md:px-8 md:pb-16">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-4">
          <h2 id="templates-heading" className="font-display text-xl font-medium tracking-[-0.02em] text-foreground">{t("Templates")}</h2>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {templates.map((template, index) => (
            <li data-template-id={template.id} key={template.id} className="min-w-0">
              <button type="button" onClick={() => onSelect?.(template.id)} aria-label={t("Use {name} template", { name: t(template.title) })} className="relative block aspect-[4/5] w-full overflow-hidden rounded-ui-lg bg-surface-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-soft active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Image
                  src={`/templates/covers/${template.id}-v2.webp`}
                  alt={t("{name} example", { name: t(template.title) })}
                  fill
                  unoptimized
                  priority={index < 4}
                  sizes="(max-width: 639px) 50vw, (max-width: 767px) 33vw, (max-width: 1023px) 25vw, (max-width: 1535px) 17vw, 205px"
                  className="object-cover"
                />
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-surface-dark/70 to-transparent" />
                <span className="absolute inset-x-0 bottom-0 p-3 text-left text-sm font-medium leading-snug text-white">{t(template.title)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
