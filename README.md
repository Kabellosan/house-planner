# House Planner

A web app for planning the new house together: enter each room from tape-measure
measurements, attach photos, then try out furniture to scale in 2D and 3D, including
real IKEA Denmark products.

## What it does

- **Rooms:** walk around the room and enter each wall's length and which way you turn.
  Rectangles and L-shapes have shortcuts. Add doors (with hinge side and swing), windows
  (with sill height) and open passages. Upload reference photos per room.
- **Planner:** drag furniture in a top-down plan, rotate with the handle or `R`, and see it
  live in 3D (overview, top-down and eye-level cameras). Items snap flush to walls and into
  corners (hold Shift to place freely). Try alternative layouts per room.
- **Checks:** flags furniture that overlaps, sticks through walls, blocks a door swing, sits
  within 60 cm of a doorway, covers a window, or doesn't have its usual free space in front
  (e.g. 60 cm beside a bed, 70 cm in front of a wardrobe).
- **IKEA search:** searches ikea.com/dk, reads each product's real dimensions and materials,
  and drops it into the plan at the right size with its price.
- **Vegan filter:** on by default. Hides products whose materials list leather, wool, down,
  feathers, silk, animal hair, beeswax or shellac. Faux leather and "leather look" pass.
  Products with no materials listed show "materials unknown".
- **Shared:** both people sign in and join the same home with an invite code. Edits sync
  live between devices.

## How it's built

- React + TypeScript + Vite, three.js via react-three-fiber for 3D.
- Supabase (free tier) for sign-in, the database, photo storage and the IKEA proxy.
  Row-level security means only members of a home can see its rooms, layouts and photos.
- Hosted on GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.

IKEA has no official public API. `supabase/functions/ikea-search` calls the same endpoints
the IKEA website uses, caches product details for 14 days, and only accepts signed-in users.
If IKEA changes their site it may break; custom furniture by size always works.

## Developing

```bash
npm install
npm run dev     # local dev server
npm test        # geometry tests
npm run build
```

"Try it without an account" runs the app with data saved in the browser only, which is
handy for development.

## Later

AI restyling of room photos: photos are already stored per room, so a future step can send
a photo plus the layout's furniture list to an image model.
