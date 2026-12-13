package dev.nicoweyin.nicoclient;

import net.minecraft.client.Minecraft;
import java.io.IOException;
import java.nio.file.ClosedWatchServiceException;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardWatchEventKinds;
import java.nio.file.WatchEvent;
import java.nio.file.WatchKey;
import java.nio.file.WatchService;

/** A card when a screenshot is saved, whichever way it was taken (F2, another mod or a key you set). */
public final class Screenshots {
    private static WatchService watcher;
    private static int retry;

    private Screenshots() {}

    /** Called every client tick; costs nothing until a file appears. */
    public static void tick(Minecraft client) {
        if (!NicoClientMod.MODULES.screenshotToast.enabled) return;
        if (watcher == null) {
            if (retry-- > 0) return;
            retry = 200; // If watching fails, try again in ten seconds.
            Path folder = client.gameDirectory.toPath().resolve("screenshots");
            try {
                // Minecraft makes this folder with the first screenshot; making it now means that one is not missed.
                Files.createDirectories(folder);
                watcher = FileSystems.getDefault().newWatchService();
                folder.register(watcher, StandardWatchEventKinds.ENTRY_CREATE);
            } catch (IOException e) { watcher = null; return; }
        }
        WatchKey key;
        try { key = watcher.poll(); } catch (ClosedWatchServiceException e) { watcher = null; return; }
        if (key == null) return;
        for (WatchEvent<?> event : key.pollEvents()) {
            if (event.context() instanceof Path file && file.toString().toLowerCase().endsWith(".png")) saved(file.toString());
        }
        if (!key.reset()) { try { watcher.close(); } catch (IOException ignored) {} watcher = null; }
    }

    public static void saved(String name) {
        Notify.show("Screenshot saved", name, Notify.GOOD);
    }
}
