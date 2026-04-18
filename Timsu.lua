obs = obslua

local youtube_channel = ""
local twitch_channel = ""
local font_size = 40
local font_weight = 850
local animations = true
local platform_icons = true
local source_width = 450
local source_height = 700
local server_running = false
local INSTALL_DIR = "C:\\Timsu\\"
local PORT = 4455

function script_description()
    return '<center><h2>Timsu - Stream With Swag</h2>' ..
        '<p style="color:#aaa;">Stream with a customizable live-chat on YouTube and Twitch</p></center>'
end

function get_overlay_url()
    local p = {}
    if youtube_channel ~= "" then p[#p+1] = "c=" .. youtube_channel end
    if twitch_channel ~= "" then p[#p+1] = "t=" .. twitch_channel end
    p[#p+1] = "size=" .. font_size
    p[#p+1] = "weight=" .. font_weight
    if not animations then p[#p+1] = "anim=0" end
    if not platform_icons then p[#p+1] = "icons=0" end
    return "http://localhost:" .. PORT .. "/overlay.html?" .. table.concat(p, "&")
end

function start_server()
    stop_server()
    local vbs = INSTALL_DIR .. "start-hidden.vbs"
    os.execute('wscript "' .. vbs .. '" ' .. PORT)
    server_running = true
    obs.script_log(obs.LOG_INFO, "[Timsu] Server started")
end

function stop_server()
    if server_running then
        os.execute('wscript "' .. INSTALL_DIR .. 'kill-silent.vbs"')
        server_running = false
        obs.script_log(obs.LOG_INFO, "[Timsu] Server stopped")
    end
end

function update_source()
    local ss = obs.obs_frontend_get_current_scene()
    if not ss then return end
    local scene = obs.obs_scene_from_source(ss)
    local url = get_overlay_url()
    local existing = obs.obs_scene_find_source(scene, "Timsu")
    if existing then
        local src = obs.obs_sceneitem_get_source(existing)
        local s = obs.obs_source_get_settings(src)
        obs.obs_data_set_string(s, "url", url)
        obs.obs_source_update(src, s)
        obs.obs_data_release(s)
    else
        local s = obs.obs_data_create()
        obs.obs_data_set_string(s, "url", url)
        obs.obs_data_set_int(s, "width", source_width)
        obs.obs_data_set_int(s, "height", source_height)
        obs.obs_data_set_bool(s, "shutdown", false)
        local src = obs.obs_source_create("browser_source", "Timsu", s, nil)
        obs.obs_scene_add(scene, src)
        obs.obs_source_release(src)
        obs.obs_data_release(s)
    end
    obs.obs_source_release(ss)
    obs.script_log(obs.LOG_INFO, "[Timsu] Updated: " .. url)
end

function restart_clicked(props, prop) stop_server(); start_server(); return true end
function update_clicked(props, prop) update_source(); return true end

function script_properties()
    local p = obs.obs_properties_create()

    obs.obs_properties_add_text(p, "sep1", "", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_text(p, "youtube_channel", "YouTube Handle", obs.OBS_TEXT_DEFAULT)
    obs.obs_properties_add_text(p, "twitch_channel", "Twitch Channel", obs.OBS_TEXT_DEFAULT)

    obs.obs_properties_add_text(p, "sep2", "", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_int(p, "font_size", "Font Size", 10, 80, 1)
    obs.obs_properties_add_int(p, "font_weight", "Font Weight", 100, 900, 50)

    obs.obs_properties_add_text(p, "sep3", "", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_bool(p, "animations", "Animations")
    obs.obs_properties_add_bool(p, "platform_icons", "Platform Icons")

    obs.obs_properties_add_text(p, "sep4", "", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_int(p, "source_width", "Width", 100, 1920, 10)
    obs.obs_properties_add_int(p, "source_height", "Height", 100, 1080, 10)

    obs.obs_properties_add_text(p, "sep5", "", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_button(p, "btn_update", "Update", update_clicked)
    obs.obs_properties_add_button(p, "btn_restart", "Restart Server", restart_clicked)

    return p
end

function script_defaults(s)
    obs.obs_data_set_default_string(s, "youtube_channel", "")
    obs.obs_data_set_default_string(s, "twitch_channel", "")
    obs.obs_data_set_default_int(s, "font_size", 40)
    obs.obs_data_set_default_int(s, "font_weight", 850)
    obs.obs_data_set_default_bool(s, "animations", true)
    obs.obs_data_set_default_bool(s, "platform_icons", true)
    obs.obs_data_set_default_int(s, "source_width", 450)
    obs.obs_data_set_default_int(s, "source_height", 700)
end

function script_update(s)
    youtube_channel = obs.obs_data_get_string(s, "youtube_channel")
    twitch_channel = obs.obs_data_get_string(s, "twitch_channel")
    font_size = obs.obs_data_get_int(s, "font_size")
    font_weight = obs.obs_data_get_int(s, "font_weight")
    animations = obs.obs_data_get_bool(s, "animations")
    platform_icons = obs.obs_data_get_bool(s, "platform_icons")
    source_width = obs.obs_data_get_int(s, "source_width")
    source_height = obs.obs_data_get_int(s, "source_height")
end

function script_load(s)
    script_update(s)
    start_server()
end

function script_unload()
    stop_server()
end
