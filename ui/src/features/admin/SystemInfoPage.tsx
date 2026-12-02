import { Ban, CheckCircle2, Cpu, HardDrive, type LucideIcon, MemoryStick } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Heading1 } from '@/components/Heading1'
import { Heading3 } from '@/components/Heading3'
import { ChartLoadingSkeleton } from '@/components/ui/ChartLoadingSkeleton'
import { LoadingSkeletonDD } from '@/components/ui/LoadingSkeletonDD'
import { formatBytes } from '@/lib/bytes'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { CustomGaugeChart } from './CustomGaugeChart'

type Disks = components['schemas']['SysExtraInfo']['disks']

const diskUsage = (disks: Disks) => {
    const total = disks.reduce((sum, disk) => sum + disk.total_space, 0)
    const available = disks.reduce((sum, disk) => sum + disk.available_space, 0)
    return { total, used: total - available }
}

type UsageCardProps = {
    icon: LucideIcon
    title: string
    /** Undefined while loading. */
    gauge?: { used: number; max: number; labels: [string, string]; unit: 'percent' | 'capacity' }
}

const UsageCard = ({ icon: Icon, title, gauge }: UsageCardProps) => (
    <section className="p-8 rounded-xl shadow-lifted">
        <span className="flex items-center gap-2 mb-2">
            <Icon size={22} className="text-muted-foreground" aria-hidden="true" />
            <Heading3>{title}</Heading3>
        </span>
        {gauge ? (
            <CustomGaugeChart
                fill="var(--primary)"
                labels={gauge.labels}
                labelUnit={gauge.unit}
                max={gauge.max}
                value={gauge.used}
            />
        ) : (
            <ChartLoadingSkeleton />
        )}
    </section>
)

const InfoRow = ({ term, loading, children }: { term: string; loading: boolean; children: ReactNode }) => (
    <>
        <dt className="font-medium text-foreground">{term}</dt>
        <LoadingSkeletonDD loading={loading} text={children} />
    </>
)

export const SystemInfoPage = () => {
    const { t } = useTranslation()
    const system = $api.useQuery('get', '/api/v1/sys/info')
    const build = $api.useQuery('get', '/api/v1/info')
    const config = $api.useQuery('get', '/api/v1/sys/config').data
    const info = system.data
    const disks = info && diskUsage(info.disks)

    return (
        <>
            <Heading1 className="mb-10">{t('system-info')}</Heading1>

            <div className="grid xs:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8 md:gap-y-16">
                <UsageCard
                    icon={Cpu}
                    title={t('cpu-usage')}
                    gauge={
                        info && {
                            used: info.system.cpus.global,
                            max: 100,
                            labels: [t('used-cpu'), t('free-cpu')],
                            unit: 'percent',
                        }
                    }
                />
                <UsageCard
                    icon={MemoryStick}
                    title={t('memory-usage')}
                    gauge={
                        info && {
                            used: info.system.mem_total - info.system.mem_available,
                            max: info.system.mem_total,
                            labels: [t('used-memory'), t('free-memory')],
                            unit: 'capacity',
                        }
                    }
                />
                <UsageCard
                    icon={HardDrive}
                    title={t('disk-usage')}
                    gauge={
                        disks && {
                            used: disks.used,
                            max: disks.total,
                            labels: [t('used-disk'), t('free-disk')],
                            unit: 'capacity',
                        }
                    }
                />

                <section>
                    <Heading3 className="mb-6">{t('hardware')}</Heading3>
                    <dl className="grid lg:grid-cols-2 gap-2 lg:gap-6 text-sm">
                        <InfoRow term={t('cpu-brand')} loading={system.isPending}>
                            {info?.system.cpus.cpus[0]?.brand}
                        </InfoRow>
                        <InfoRow term={t('cpu-cores')} loading={system.isPending}>
                            {info?.system.cpus.cpus.length}
                        </InfoRow>
                        <InfoRow term={t('podcast-size')} loading={system.isPending}>
                            {info && formatBytes(info.podcast_directory)}
                        </InfoRow>
                    </dl>
                </section>

                <section className="col-span-1 xs:col-span-2">
                    <Heading3 className="mb-6">{t('system-configuration')}</Heading3>
                    <dl className="grid grid-cols-1 xs:grid-cols-[auto_auto] gap-2 xs:gap-6 text-sm">
                        <dt className="font-medium text-foreground">{t('podindex-configured')}</dt>
                        <dd className="text-muted-foreground">
                            {config?.podindexConfigured ? (
                                <CheckCircle2 size={20} className="text-success inline-block" aria-label={t('yes')} />
                            ) : (
                                <Ban size={20} className="text-destructive inline-block" aria-label={t('no')} />
                            )}
                        </dd>
                        <dt className="font-medium text-foreground">{t('rss-feed')}</dt>
                        <dd>
                            <a
                                className="text-foreground hover:text-foreground/70"
                                href={config?.rssFeed}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {config?.rssFeed}
                            </a>
                        </dd>
                        <InfoRow term={t('version')} loading={build.isPending}>
                            {build.data?.version}
                        </InfoRow>
                        <InfoRow term={t('commit')} loading={build.isPending}>
                            {build.data?.commit}
                        </InfoRow>
                        <InfoRow term={t('ci-build')} loading={build.isPending}>
                            {build.data?.ci}
                        </InfoRow>
                        <InfoRow term={t('build-date')} loading={build.isPending}>
                            {build.data?.time}
                        </InfoRow>
                        <InfoRow term={t('branch')} loading={build.isPending}>
                            {build.data?.ref}
                        </InfoRow>
                        <InfoRow term={t('os')} loading={build.isPending}>
                            {build.data?.os}
                        </InfoRow>
                    </dl>
                </section>
            </div>
        </>
    )
}
