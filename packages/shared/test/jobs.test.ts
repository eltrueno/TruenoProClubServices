/**
 * Trabajos del panel (src/jobs.ts): los del ingest llevan su réplica en el id (`réplica~uuid`) para
 * que el api pregunte a esa réplica y no a otra que no lo conoce.
 */
import { afterEach, describe, expect, it } from "vitest"
import { clearJobs, getJob, ingestReplicaQueue, jobReplica, replicaName, startJob } from "../src/jobs.js"

afterEach(() => clearJobs())

describe("trabajos de varias réplicas", () => {
    it("el id lleva la réplica y se sabe a qué cola preguntar", () => {
        const replica = replicaName("ingest-7f3a:01")
        expect(replica).toBe("ingest-7f3a-01")
        const job = startJob("sync", "Sincronizar con EA", null, async () => ({ summary: "ok" }), { idPrefix: `${replica}~` })
        expect(jobReplica(job.id)).toBe(replica)
        expect(ingestReplicaQueue(replica)).toBe("ingest.rpc.ingest-7f3a-01")
        expect(getJob(job.id)?.id).toBe(job.id)
    })

    it("los del worker no llevan réplica", () => {
        const job = startJob("recalculate", "Recalcular stats", null, async () => ({ summary: "ok" }))
        expect(jobReplica(job.id)).toBeNull()
    })
})
