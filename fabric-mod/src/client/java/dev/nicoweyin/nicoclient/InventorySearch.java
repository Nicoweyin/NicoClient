package dev.nicoweyin.nicoclient;

import dev.nicoweyin.nicoclient.mixin.ContainerScreenAccessor;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.ScreenKeyboardEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.CreativeModeInventoryScreen;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import org.lwjgl.glfw.GLFW;
import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

/** A search box above inventories and chests. Slots that do not match are dimmed, so the items you look for stand out. */
public final class InventorySearch {
    private static final int HEIGHT = 12;
    /** The text stays while you move items between chests, until the box is cleared. */
    private static String query = "";
    private static final Map<Screen, EditBox> BOXES = new WeakHashMap<>();

    private InventorySearch() {}

    public static String query() { return query; }

    public static void register() {
        ScreenEvents.AFTER_INIT.register((client, screen, width, height) -> {
            // The creative inventory has its own search.
            if (!(screen instanceof AbstractContainerScreen<?> container) || screen instanceof CreativeModeInventoryScreen) return;
            if (!NicoClientMod.MODULES.inventorySearch.enabled) return;
            ContainerScreenAccessor panel = (ContainerScreenAccessor) container;
            EditBox box = new EditBox(client.font, panel.nicoclient$left() + 2, panel.nicoclient$top() - HEIGHT - 3, Math.min(120, panel.nicoclient$width() - 4), HEIGHT, Component.literal("Search"));
            box.setMaxLength(40);
            box.setHint(Component.literal("Search items…"));
            box.setValue(query);
            box.setResponder(text -> query = text);
            Screens.getButtons(screen).add(box);
            BOXES.put(screen, box);

            // While typing, letters must not close the inventory or swap hotbar slots.
            ScreenKeyboardEvents.allowKeyPress(screen).register((current, event) -> {
                if (!box.isFocused()) {
                    // Ctrl+F jumps into the box.
                    if (event.key() == GLFW.GLFW_KEY_F && (event.modifiers() & GLFW.GLFW_MOD_CONTROL) != 0) { current.setFocused(box); box.setFocused(true); return false; }
                    return true;
                }
                if (event.key() == GLFW.GLFW_KEY_ESCAPE) { box.setFocused(false); current.setFocused(null); return false; }
                box.keyPressed(event);
                return false;
            });
            ScreenEvents.afterRender(screen).register((current, graphics, mouseX, mouseY, delta) -> dim(container, panel, box, graphics));
        });
    }

    private static void dim(AbstractContainerScreen<?> container, ContainerScreenAccessor panel, EditBox box, GuiGraphics graphics) {
        // The recipe book moves the panel; the box follows it.
        box.setX(panel.nicoclient$left() + 2);
        box.setY(panel.nicoclient$top() - HEIGHT - 3);
        String wanted = query.trim().toLowerCase(Locale.ROOT);
        if (wanted.isEmpty()) return;
        int left = panel.nicoclient$left(), top = panel.nicoclient$top();
        for (Slot slot : container.getMenu().slots) {
            if (!slot.isActive()) continue;
            int x = left + slot.x, y = top + slot.y;
            if (matches(slot.getItem(), wanted)) {
                graphics.fill(x - 1, y - 1, x + 17, y, Ui.accent());
                graphics.fill(x - 1, y + 16, x + 17, y + 17, Ui.accent());
                graphics.fill(x - 1, y, x, y + 16, Ui.accent());
                graphics.fill(x + 16, y, x + 17, y + 16, Ui.accent());
            } else graphics.fill(x, y, x + 16, y + 16, 0xC0151826);
        }
    }

    /** Matches the shown name, the item id ("diamond_sword" as "diamond sword") and custom names. */
    public static boolean matches(ItemStack stack, String wanted) {
        if (stack.isEmpty()) return false;
        if (stack.getHoverName().getString().toLowerCase(Locale.ROOT).contains(wanted)) return true;
        return BuiltInRegistries.ITEM.getKey(stack.getItem()).getPath().replace('_', ' ').contains(wanted);
    }

    /** For the game test. */
    public static EditBox box(Screen screen) { return BOXES.get(screen); }
    public static void reset() { query = ""; }
}
