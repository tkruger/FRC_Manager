// Page actions the container page's header fires (its Edit, Add drawer and Delete buttons).
// Client-safe.

export const CONTAINER_ACTIONS = {
  edit:    "container:edit",
  addArea: "container:add-area",
  remove:  "container:delete",
} as const;

/** The locations list's "+ Location" button */
export const LOCATIONS_ACTIONS = {
  add: "locations:add",
} as const;
