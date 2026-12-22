data:extend({
  {
    type = "bool-setting",
    name = "fka-export-on-data-stage",
    setting_type = "startup",
    default_value = true,
    order = "a"
  },
  {
    type = "bool-setting",
    name = "fka-include-hidden",
    setting_type = "startup",
    default_value = false,
    order = "b"
  },
  {
    type = "bool-setting",
    name = "fka-auto-export-on-init",
    setting_type = "runtime-global",
    default_value = false,
    order = "c"
  }
})
