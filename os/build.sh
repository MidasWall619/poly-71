#!/bin/bash
# Builds a bootable disk image. Run as root on Ubuntu 24.04 or later:  sudo os/build.sh [OUTPUT.img]
# Needs: debootstrap gdisk dosfstools mtools e2fsprogs
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(realpath -m "${1:-agentos.img}")
WORK=${WORK:-$(mktemp -d /var/tmp/agentos.XXXX)}
MIRROR=${MIRROR:-http://archive.ubuntu.com/ubuntu}
SUITE=resolute          # Ubuntu 26.04 LTS
NVIDIA=595              # open kernel modules, signed by Ubuntu, so Secure Boot can stay on
ROOT_MB=${ROOT_MB:-9000}
R=$WORK/root
say() { printf '\n=== %s\n' "$*"; }
cleanup() { for m in proc sys dev/pts dev; do mountpoint -q "$R/$m" && umount -l "$R/$m"; done; return 0; }
trap cleanup EXIT
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
[ ! -e "$R" ] || { echo "$R already exists. Choose another WORK folder."; exit 1; }

say "Base system"
SCRIPT=/usr/share/debootstrap/scripts/$SUITE
[ -e "$SCRIPT" ] || SCRIPT=/usr/share/debootstrap/scripts/noble
mkdir -p "$WORK"
debootstrap --variant=minbase --components=main,restricted,universe "$SUITE" "$R" "$MIRROR" "$SCRIPT" >"$WORK/debootstrap.log" ||
  { tail -20 "$WORK/debootstrap.log"; exit 1; }
printf 'deb %s %s main restricted universe\n' "$MIRROR" "$SUITE" "$MIRROR" "$SUITE-updates" \
  "${SECURITY:-http://security.ubuntu.com/ubuntu}" "$SUITE-security" >"$R/etc/apt/sources.list"
printf '#!/bin/sh\nexit 101\n' >"$R/usr/sbin/policy-rc.d"; chmod +x "$R/usr/sbin/policy-rc.d"
printf 'APT::Install-Recommends "false";\n' >"$R/etc/apt/apt.conf.d/90agentos"
[ -z "${http_proxy:-}" ] || printf 'Acquire::http::Proxy "%s";\n' "$http_proxy" >"$R/etc/apt/apt.conf.d/99build"
rm -f "$R/etc/resolv.conf"; cp -L /etc/resolv.conf "$R/etc/resolv.conf"
mount -t proc proc "$R/proc"; mount -t sysfs sys "$R/sys"; mount --bind /dev "$R/dev"; mount -t devpts devpts "$R/dev/pts"
in_root() { chroot "$R" env DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8 PATH=/usr/sbin:/usr/bin:/sbin:/bin "$@"; }

say "Packages"
in_root apt-get -qq update
in_root apt-get -qq -y dist-upgrade >"$WORK/apt.log" 2>&1
KERNEL=$(in_root apt-cache depends linux-modules-nvidia-$NVIDIA-open-generic | grep -oE '[0-9]+\.[0-9.]+-[0-9]+-generic' | sort -V | tail -1)
[ -n "$KERNEL" ] || { echo "No kernel with ready-made NVIDIA $NVIDIA modules was found."; exit 1; }
echo "Kernel $KERNEL"
# Some packages try to rebuild start-up files for the kernel this build is running on. Hold that back, and do it once below.
in_root apt-get -qq -y install initramfs-tools >>"$WORK/apt.log" 2>&1
in_root dpkg-divert --quiet --local --rename --add /usr/sbin/update-initramfs
ln -s /bin/true "$R/usr/sbin/update-initramfs"
# shellcheck disable=SC2046
in_root apt-get -qq -y install $(grep -vE '^\s*(#|$)' "$HERE/packages") \
  "linux-image-$KERNEL" "linux-modules-$KERNEL" "linux-modules-nvidia-$NVIDIA-open-$KERNEL" \
  "libnvidia-gl-$NVIDIA" "libnvidia-compute-$NVIDIA" "nvidia-utils-$NVIDIA" "nvidia-kernel-common-$NVIDIA" >>"$WORK/apt.log" 2>&1 ||
  { tail -30 "$WORK/apt.log"; exit 1; }

say "Our own files"
cp -r --no-preserve=ownership "$HERE/files/." "$R/"
chmod 755 "$R"/usr/lib/agentos/* "$R"/usr/local/bin/agentos
mkdir -p "$R/opt/hotswap" "$R/srv" "$R/media"
(cd "$HERE/.." && cp -r --no-preserve=ownership app.py library.py index.html library.html growth.html addons.html exam config.json packs README.md FORMAT.md "$R/opt/hotswap/")
printf 'AgentOS built %s from %s%s\n' "$(date -u +%F)" "$(git -C "$HERE" rev-parse --short HEAD 2>/dev/null || echo unknown)" "${RELEASE_NOTE:+ ($RELEASE_NOTE)}" >"$R/etc/agentos-release"
in_root groupadd -r agents
in_root useradd -r -g agents -G video,render -d /srv/agents-home -s /usr/sbin/nologin agents
in_root useradd -m -G agents,video,render,input -s /usr/sbin/nologin screen
in_root useradd -m -G sudo -s /bin/bash owner
in_root passwd -q -l root; in_root passwd -q -l owner
echo agentos >"$R/etc/hostname"; printf '127.0.0.1 localhost agentos\n::1 localhost\n' >"$R/etc/hosts"
: >"$R/etc/machine-id"   # made fresh on every machine
ROOT_ID=$(cat /proc/sys/kernel/random/uuid)
printf 'UUID=%s / ext4 defaults,noatime 0 1\n' "$ROOT_ID" >"$R/etc/fstab"
in_root unshare -n nft -c -f /etc/nftables.conf && in_root unshare -n nft -c -f /usr/lib/agentos/online.nft || { echo "The firewall rules have a mistake."; exit 1; }
in_root python3 -m py_compile /usr/lib/agentos/window /opt/hotswap/app.py /opt/hotswap/library.py && find "${R:?}/opt/hotswap" "${R:?}/usr/lib/agentos" -name __pycache__ -prune -exec rm -r {} +
in_root systemctl -q enable agentos-unlock hotswap llama agentos-screen nftables agentos-backup.timer agentos-power.path agentos-power.timer nut-server nut-monitor
chroot "$R" chown root:nut /etc/nut/upsd.users /etc/nut/upsmon.conf; chmod 640 "$R/etc/nut/upsd.users" "$R/etc/nut/upsmon.conf"
in_root systemctl -q disable systemd-timesyncd.service || true
in_root systemctl -q disable systemd-networkd.service systemd-resolved.service apt-daily.timer apt-daily-upgrade.timer || true
in_root systemctl -q mask getty@tty1 sleep.target suspend.target hibernate.target hybrid-sleep.target systemd-networkd-wait-online
in_root systemctl -q set-default graphical.target
sed -i 's/^MODULES=.*/MODULES=most/' "$R/etc/initramfs-tools/initramfs.conf"   # starts on any PC, from any kind of drive
rm -f "$R/usr/sbin/update-initramfs"; in_root dpkg-divert --quiet --local --rename --remove /usr/sbin/update-initramfs
in_root update-initramfs -c -k "$KERNEL" >>"$WORK/apt.log" 2>&1
ln -sf "vmlinuz-$KERNEL" "$R/boot/vmlinuz"; ln -sf "initrd.img-$KERNEL" "$R/boot/initrd.img"

say "Start-up files"
E=$WORK/esp; mkdir -p "$E/EFI/BOOT" "$E/EFI/ubuntu"
cp -L "$R/usr/lib/shim/shimx64.efi.signed.latest" "$E/EFI/BOOT/BOOTX64.EFI"
cp "$R/usr/lib/shim/mmx64.efi" "$E/EFI/BOOT/"
cp "$R/usr/lib/grub/x86_64-efi-signed/grubx64.efi.signed" "$E/EFI/BOOT/grubx64.efi"
sed "s/@ROOT_ID@/$ROOT_ID/g; s/@EXTRA@/${KERNEL_ARGS:-}/g" "$HERE/grub.cfg" >"$E/EFI/ubuntu/grub.cfg"
in_root /usr/lib/agentos/bios-prepare
cp -r "$R/usr/lib/grub/i386-pc" "$E/EFI/ubuntu/"   # old-style BIOS reads the same menu, with these modules

say "Tidying"
in_root apt-get -qq clean
in_root dpkg-query -W -f '${Package} ${Version}\n' >"$OUT.packages"
rm -f "$R/usr/sbin/policy-rc.d" "$R/etc/apt/apt.conf.d/99build" "$R/var/lib/dbus/machine-id"
find "${R:?}/var/lib/apt/lists" -type f -delete
ln -sf ../run/systemd/resolve/stub-resolv.conf "$R/etc/resolv.conf"
cleanup
du -sm "$R" | awk '{print "System size: " $1 " MB"}'

say "Disk image"
rm -f "$OUT"; ESP_MB=260
truncate -s $((ESP_MB + ROOT_MB + 4))M "$OUT"
sgdisk -n "1:2048:+${ESP_MB}M" -t 1:ef00 -c 1:agentos-start -n "2:0:+${ROOT_MB}M" -t 2:8304 -c 2:agentos-system "$OUT" >/dev/null
sgdisk -a 1 -n 4:34:2047 -t 4:ef02 -c 4:agentos-bios "$OUT" >/dev/null
mkfs.vfat -F 32 -n AGENTSTART -C "$WORK/esp.img" $((ESP_MB * 1024)) >/dev/null
mcopy -s -i "$WORK/esp.img" "$E/EFI" ::/
mkfs.ext4 -q -F -L agentos-system -U "$ROOT_ID" -O metadata_csum_seed -d "$R" "$WORK/root.img" "${ROOT_MB}M"
dd if="$WORK/esp.img" of="$OUT" bs=1M seek=1 conv=notrunc,sparse status=none
dd if="$WORK/root.img" of="$OUT" bs=1M seek=$((1 + ESP_MB)) conv=notrunc,sparse status=none
"$R/usr/lib/agentos/bios-install" "$OUT" "$R/usr/lib/agentos/bios"
sgdisk -v "$OUT" | tail -1
rm -f "$WORK/esp.img" "$WORK/root.img"
say "Done: $OUT"
echo "The build folder $WORK can be deleted."
